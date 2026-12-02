import { createHash } from "node:crypto";
import type { Request, Response } from "express";
import { logger } from "./logger";
import { runRedis } from "./redis";

type CacheTag =
  | "auth"
  | "users"
  | "employees"
  | "departments"
  | "designations"
  | "attendance"
  | "office-locations"
  | "tracking"
  | "leaves"
  | "holidays"
  | "expenses"
  | "vendors"
  | "visits"
  | "payroll"
  | "salary-structures"
  | "jobs"
  | "applicants"
  | "dashboard"
  | "notifications";

interface CacheLookup {
  key: string;
  tag: CacheTag;
  ttlSeconds: number;
}

const ALL_DATA_TAGS: CacheTag[] = [
  "auth",
  "users",
  "employees",
  "departments",
  "designations",
  "attendance",
  "office-locations",
  "tracking",
  "leaves",
  "holidays",
  "expenses",
  "vendors",
  "visits",
  "payroll",
  "salary-structures",
  "jobs",
  "applicants",
  "dashboard",
  "notifications",
];

const MUTATION_DEPENDENCIES: Record<CacheTag, CacheTag[]> = {
  auth: ["auth", "users", "employees", "departments", "dashboard"],
  users: ALL_DATA_TAGS,
  employees: ALL_DATA_TAGS,
  departments: ["departments", "designations", "employees", "dashboard"],
  designations: ["designations", "employees"],
  attendance: ["attendance", "tracking", "dashboard"],
  "office-locations": ["office-locations"],
  tracking: ["tracking"],
  leaves: ["leaves", "dashboard"],
  holidays: ["holidays"],
  expenses: ["expenses", "dashboard"],
  vendors: ["vendors", "visits"],
  visits: ["visits", "vendors", "dashboard"],
  payroll: ["payroll"],
  "salary-structures": ["salary-structures", "payroll"],
  jobs: ["jobs", "applicants", "dashboard"],
  applicants: ["applicants", "jobs", "dashboard"],
  dashboard: ["dashboard"],
  notifications: ["notifications"],
};

function tagForPath(path: string): CacheTag | null {
  if (path.startsWith("/api/auth/")) return "auth";
  if (path.startsWith("/api/users")) return "users";
  if (path.startsWith("/api/employees")) return "employees";
  if (path.startsWith("/api/departments")) return "departments";
  if (path.startsWith("/api/designations")) return "designations";
  if (path.startsWith("/api/attendance")) return "attendance";
  if (path.startsWith("/api/office-locations")) return "office-locations";
  if (path.startsWith("/api/tracking")) return "tracking";
  if (path.startsWith("/api/leaves")) return "leaves";
  if (path.startsWith("/api/holidays")) return "holidays";
  if (path.startsWith("/api/expenses")) return "expenses";
  if (path.startsWith("/api/vendors")) return "vendors";
  if (path.startsWith("/api/visits")) return "visits";
  if (path.startsWith("/api/payroll")) return "payroll";
  if (path.startsWith("/api/salary-structures")) return "salary-structures";
  if (path.startsWith("/api/jobs")) return "jobs";
  if (path.startsWith("/api/applicants")) return "applicants";
  if (path.startsWith("/api/dashboard")) return "dashboard";
  if (path.startsWith("/api/notifications")) return "notifications";
  return null;
}

function ttlForPath(path: string): number {
  if (path.startsWith("/api/tracking/live")) return 30;
  if (path.startsWith("/api/notifications")) return 30;
  if (path.startsWith("/api/auth/me")) return 30;
  if (
    path.includes("/today") ||
    path.includes("/summary") ||
    path.startsWith("/api/dashboard")
  )
    return 60;
  if (
    [
      "/api/departments",
      "/api/designations",
      "/api/office-locations",
      "/api/holidays",
    ].includes(path)
  )
    return 300;
  if (/\/\d+$/.test(path)) return 180;
  return 120;
}

function canonicalRequestIdentity(req: Request): string {
  const url = new URL(req.originalUrl, "http://cache.local");
  const params = [...url.searchParams.entries()].sort(
    ([keyA, valueA], [keyB, valueB]) =>
      keyA.localeCompare(keyB) || valueA.localeCompare(valueB),
  );
  const query = new URLSearchParams(params).toString();
  return `${req.user!.userId}|${req.user!.role}|${url.pathname}${query ? `?${query}` : ""}`;
}

async function versionFor(tag: CacheTag): Promise<string | null> {
  return runRedis(
    async (redis) => (await redis.get(`crm:version:${tag}`)) ?? "0",
  );
}

async function lookupFor(req: Request): Promise<CacheLookup | null> {
  const path = new URL(req.originalUrl, "http://cache.local").pathname;
  const tag = tagForPath(path);
  if (!tag) return null;
  const version = await versionFor(tag);
  if (version === null) return null;
  const digest = createHash("sha256")
    .update(canonicalRequestIdentity(req))
    .digest("hex");
  return {
    key: `crm:${tag}:v${version}:${digest}`,
    tag,
    ttlSeconds: ttlForPath(path),
  };
}

export async function invalidate(tags: CacheTag[]): Promise<void> {
  const uniqueTags = [...new Set(tags)];
  await runRedis(async (redis) => {
    const transaction = redis.multi();
    for (const tag of uniqueTags) {
      const versionKey = `crm:version:${tag}`;
      transaction.incr(versionKey);
      transaction.expire(versionKey, 86_400);
    }
    await transaction.exec();
  });
}

function tagsForMutation(req: Request): CacheTag[] {
  const path = new URL(req.originalUrl, "http://cache.local").pathname;

  // These route groups contain both data-changing and credential-only actions.
  // Keep their invalidation scopes narrow while retaining full cascade coverage.
  if (path.startsWith("/api/auth/")) {
    return path === "/api/auth/register" ? MUTATION_DEPENDENCIES.auth : [];
  }
  if (path.startsWith("/api/users")) {
    if (req.method === "DELETE") return ALL_DATA_TAGS;
    if (req.method === "PATCH") return ["auth", "users", "employees", "departments", "dashboard"];
    if (req.method === "POST" && path === "/api/users") {
      return ["auth", "users", "employees", "departments", "dashboard"];
    }
    return [];
  }

  const tag = tagForPath(path);
  return tag ? MUTATION_DEPENDENCIES[tag] : [];
}

/** Runs after JWT validation and before route authorization/database reads. */
export async function applyRequestCache(
  req: Request,
  res: Response,
): Promise<boolean> {
  if (req.method !== "GET") {
    const tags = tagsForMutation(req);
    if (tags.length) {
      const originalSend = res.send.bind(res);
      let invalidationStarted = false;
      res.send = ((body?: unknown) => {
        if (
          !invalidationStarted &&
          res.statusCode >= 200 &&
          res.statusCode < 300
        ) {
          invalidationStarted = true;
          // Send the successful mutation response only after invalidation has
          // completed (or safely fallen back), preventing an immediate stale read.
          void invalidate(tags).finally(() => originalSend(body));
          return res;
        }
        return originalSend(body);
      }) as Response["send"];
    }
    return false;
  }

  const lookup = await lookupFor(req);
  if (!lookup) return false;

  const cached = await runRedis((redis) => redis.get(lookup.key));
  if (cached !== null) {
    try {
      logger.debug({ cacheTag: lookup.tag }, "Redis cache hit");
      res.json(JSON.parse(cached));
      return true;
    } catch {
      // A corrupt cache entry is ignored and replaced from PostgreSQL below.
      void runRedis((redis) => redis.del(lookup.key));
    }
  }

  logger.debug({ cacheTag: lookup.tag }, "Redis cache miss");
  const originalJson = res.json.bind(res);
  res.json = ((body: unknown) => {
    if (res.statusCode >= 200 && res.statusCode < 300) {
      try {
        const serialized = JSON.stringify(body);
        // Complete the cache write (or its bounded failure fallback) before
        // responding so an immediate identical request sees the new value.
        void runRedis((redis) =>
          redis.setEx(lookup.key, lookup.ttlSeconds, serialized),
        ).finally(() => originalJson(body));
        return res;
      } catch {
        // Preserve the existing response behavior if a value cannot be serialized.
      }
    }
    return originalJson(body);
  }) as Response["json"];
  return false;
}

/** Short cache for the active-user guard, invalidated by user mutations. */
export async function getCachedUserActive(
  userId: number,
): Promise<boolean | null> {
  const version = await versionFor("auth");
  if (version === null) return null;
  const value = await runRedis((redis) =>
    redis.get(`crm:auth:v${version}:user:${userId}`),
  );
  return value === null ? null : value === "1";
}

export async function cacheUserActive(
  userId: number,
  isActive: boolean,
): Promise<void> {
  const version = await versionFor("auth");
  if (version === null) return;
  await runRedis((redis) =>
    redis.setEx(
      `crm:auth:v${version}:user:${userId}`,
      30,
      isActive ? "1" : "0",
    ),
  );
}
