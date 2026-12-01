import { Router, type IRouter } from "express";
import { eq, and, sql, ilike } from "drizzle-orm";
import { z } from "zod";
import { db, vendorsTable, visitsTable, employeesTable, attendanceTable } from "@workspace/db";
import {
  ListVendorsQueryParams,
  CreateVendorBody,
  GetVendorParams,
  UpdateVendorParams,
  UpdateVendorBody,
  ListVisitsQueryParams,
  CreateVisitBody,
  GetVisitParams,
  GetVisitSummaryQueryParams,
} from "@workspace/api-zod";
import { protect, authorize } from "../middlewares/auth.js";

const router: IRouter = Router();

// ── Haversine helper ──────────────────────────────────────────────────────────
function haversineDistance(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

// ── RBAC helpers ──────────────────────────────────────────────────────────────
const ELEVATED_ROLES = ["SUPER_ADMIN", "ADMIN", "HR", "MANAGER", "TEAM_LEADER"] as const;
type ElevatedRole = (typeof ELEVATED_ROLES)[number];

function isElevated(role: string): role is ElevatedRole {
  return (ELEVATED_ROLES as readonly string[]).includes(role);
}

function fmtVisit(
  v: typeof visitsTable.$inferSelect & {
    vendorName?: string | null;
    vendorCode?: string | null;
    employeeName?: string | null;
    employeeCode?: string | null;
  }
) {
  return {
    ...v,
    vendorName: v.vendorName ?? null,
    vendorCode: v.vendorCode ?? null,
    employeeName: v.employeeName ?? null,
    employeeCode: v.employeeCode ?? null,
    checkInTime: v.checkInTime?.toISOString() ?? null,
    checkOutTime: v.checkOutTime?.toISOString() ?? null,
    createdAt: v.createdAt.toISOString(),
    isValid: v.status === "Valid",
  };
}

// ── Vendors ───────────────────────────────────────────────────────────────────
router.get("/vendors", protect, async (req, res): Promise<void> => {
  const query = ListVendorsQueryParams.safeParse(req.query);
  if (!query.success) {
    res.status(400).json({ error: query.error.message });
    return;
  }

  const rows = await db.select().from(vendorsTable).where(
    query.data.search != null ? ilike(vendorsTable.name, `%${query.data.search}%`) : undefined
  ).orderBy(vendorsTable.name);

  // get visit counts
  const counts = await db.select({
    vendorId: visitsTable.vendorId,
    count: sql<number>`count(*)::int`,
    lastVisit: sql<string>`max(${visitsTable.visitDate})`,
  }).from(visitsTable).groupBy(visitsTable.vendorId);
  const countMap = new Map(counts.map((c) => [c.vendorId, { count: c.count, lastVisit: c.lastVisit }]));

  res.json(rows.map((v) => ({
    ...v,
    visitCount: countMap.get(v.id)?.count ?? 0,
    lastVisit: countMap.get(v.id)?.lastVisit ?? null,
    createdAt: v.createdAt.toISOString(),
  })));
});

router.post("/vendors", protect, authorize("SUPER_ADMIN", "ADMIN", "HR"), async (req, res): Promise<void> => {
  const parsed = CreateVendorBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  const [vendor] = await db.insert(vendorsTable).values({
    name: parsed.data.name,
    vendorCode: parsed.data.vendorCode ?? undefined,
    contactPerson: parsed.data.contactPerson ?? undefined,
    mobile: parsed.data.mobile ?? undefined,
    email: parsed.data.email ?? undefined,
    address: parsed.data.address ?? undefined,
    lat: parsed.data.lat ?? undefined,
    lng: parsed.data.lng ?? undefined,
    radius: parsed.data.radius ?? undefined,
  }).returning();
  res.status(201).json({ ...vendor, visitCount: 0, lastVisit: null, createdAt: vendor.createdAt.toISOString() });
});

router.get("/vendors/:id", protect, async (req, res): Promise<void> => {
  const params = GetVendorParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }
  const [vendor] = await db.select().from(vendorsTable).where(eq(vendorsTable.id, params.data.id));
  if (!vendor) {
    res.status(404).json({ error: "Vendor not found" });
    return;
  }
  res.json({ ...vendor, visitCount: 0, lastVisit: null, createdAt: vendor.createdAt.toISOString() });
});

router.patch("/vendors/:id", protect, authorize("SUPER_ADMIN", "ADMIN", "HR"), async (req, res): Promise<void> => {
  const params = UpdateVendorParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }
  const parsed = UpdateVendorBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  const updateData: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(parsed.data)) {
    if (v !== undefined) updateData[k] = v;
  }
  const [vendor] = await db.update(vendorsTable).set(updateData).where(eq(vendorsTable.id, params.data.id)).returning();
  if (!vendor) {
    res.status(404).json({ error: "Vendor not found" });
    return;
  }
  res.json({ ...vendor, visitCount: 0, lastVisit: null, createdAt: vendor.createdAt.toISOString() });
});

// ── Visits ────────────────────────────────────────────────────────────────────
router.get("/visits", protect, async (req, res): Promise<void> => {
  const query = ListVisitsQueryParams.safeParse(req.query);
  if (!query.success) {
    res.status(400).json({ error: query.error.message });
    return;
  }
  const { employeeId, vendorId, date, status } = query.data;

  // Employees can only see their own visits
  let resolvedEmployeeId = employeeId;
  if (!isElevated(req.user!.role) && req.user!.employeeId) {
    resolvedEmployeeId = req.user!.employeeId;
  }

  const rows = await db.select({
    id: visitsTable.id,
    employeeId: visitsTable.employeeId,
    employeeCode: employeesTable.employeeId,
    employeeName: sql<string>`${employeesTable.firstName} || ' ' || ${employeesTable.lastName}`,
    vendorId: visitsTable.vendorId,
    vendorCode: vendorsTable.vendorCode,
    vendorName: vendorsTable.name,
    visitDate: visitsTable.visitDate,
    visitTime: visitsTable.visitTime,
    checkInTime: visitsTable.checkInTime,
    checkOutTime: visitsTable.checkOutTime,
    selfieUrl: visitsTable.selfieUrl,
    shopPhoto: visitsTable.shopPhoto,
    employeeLat: visitsTable.employeeLat,
    employeeLng: visitsTable.employeeLng,
    vendorLat: visitsTable.vendorLat,
    vendorLng: visitsTable.vendorLng,
    distance: visitsTable.distance,
    lat: visitsTable.lat,
    lng: visitsTable.lng,
    remarks: visitsTable.remarks,
    meetingNotes: visitsTable.meetingNotes,
    orderValue: visitsTable.orderValue,
    nextFollowUp: visitsTable.nextFollowUp,
    visitStatus: visitsTable.visitStatus,
    status: visitsTable.status,
    invalidReason: visitsTable.invalidReason,
    createdAt: visitsTable.createdAt,
  })
    .from(visitsTable)
    .leftJoin(employeesTable, eq(visitsTable.employeeId, employeesTable.id))
    .leftJoin(vendorsTable, eq(visitsTable.vendorId, vendorsTable.id))
    .where(
      and(
        resolvedEmployeeId != null ? eq(visitsTable.employeeId, resolvedEmployeeId) : undefined,
        vendorId != null ? eq(visitsTable.vendorId, vendorId) : undefined,
        date != null ? eq(visitsTable.visitDate, date) : undefined,
        status != null ? eq(visitsTable.status, status) : undefined
      )
    )
    .orderBy(visitsTable.createdAt);

  res.json(rows.map((r) => fmtVisit(r as any)));
});

router.post("/visits", protect, async (req, res): Promise<void> => {
  const parsed = CreateVisitBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  // ── 1. Resolve employee ID based on role ──────────────────────────────────
  let resolvedEmployeeId: number;
  if (isElevated(req.user!.role)) {
    // Manager/HR/Admin must provide employeeId
    if (!parsed.data.employeeId) {
      res.status(400).json({ error: "employeeId is required for Manager/HR/Admin." });
      return;
    }
    resolvedEmployeeId = parsed.data.employeeId;
  } else {
    // Employees always use their own identity — ignore any provided employeeId
    if (!req.user!.employeeId) {
      res.status(400).json({ error: "Your account is not linked to an employee record." });
      return;
    }
    resolvedEmployeeId = req.user!.employeeId;
  }

  // ── 2. Shop photo is mandatory ────────────────────────────────────────────
  if (!parsed.data.shopPhoto || parsed.data.shopPhoto.trim() === "") {
    res.status(400).json({ error: "Shop photo is mandatory. Please capture a live photo of the vendor's shop." });
    return;
  }

  // ── 3. Employee GPS is mandatory ──────────────────────────────────────────
  if (parsed.data.employeeLat == null || parsed.data.employeeLng == null) {
    res.status(400).json({ error: "Employee GPS location is required to log a visit." });
    return;
  }

  // ── 4. Fetch vendor and its coordinates ───────────────────────────────────
  const [vendor] = await db.select().from(vendorsTable).where(eq(vendorsTable.id, parsed.data.vendorId));
  if (!vendor) {
    res.status(404).json({ error: "Vendor not found." });
    return;
  }

  const vendorLat = vendor.lat ?? null;
  const vendorLng = vendor.lng ?? null;
  const vendorRadius = vendor.radius ?? 50;

  // ── 5. Geo-fencing validation ─────────────────────────────────────────────
  let distanceMetres: number | null = null;
  let visitStatus = "Completed";
  let geoStatus = "Valid";
  let invalidReason: string | null = null;

  if (vendorLat != null && vendorLng != null) {
    distanceMetres = haversineDistance(
      parsed.data.employeeLat,
      parsed.data.employeeLng,
      vendorLat,
      vendorLng
    );

    if (distanceMetres <= vendorRadius) {
      visitStatus = "Inside Range";
      geoStatus = "Valid";
    } else {
      visitStatus = "Outside Range";
      geoStatus = "Invalid";
      invalidReason = `Outside allowed radius of ${vendorRadius}m (distance: ${Math.round(distanceMetres)}m)`;
      // Block submission if vendor has geo-fencing enabled (lat/lng configured)
      res.status(403).json({
        error: `You are not at the vendor location. Distance: ${Math.round(distanceMetres)}m, allowed radius: ${vendorRadius}m.`,
        distance: Math.round(distanceMetres),
        allowedRadius: vendorRadius,
        visitStatus: "Outside Range",
      });
      return;
    }
  } else {
    // Vendor has no GPS configured — mark as Completed but note no geo check
    visitStatus = "Completed";
    geoStatus = "Valid";
  }

  const today = new Date().toISOString().split("T")[0]!;
  const now = new Date();
  const visitTime = now.toTimeString().slice(0, 5); // "HH:MM"

  const [visit] = await db.insert(visitsTable).values({
    employeeId: resolvedEmployeeId,
    vendorId: parsed.data.vendorId,
    visitDate: today,
    visitTime,
    checkInTime: now,
    selfieUrl: parsed.data.selfieUrl ?? undefined,
    shopPhoto: parsed.data.shopPhoto,
    employeeLat: parsed.data.employeeLat,
    employeeLng: parsed.data.employeeLng,
    vendorLat: vendorLat ?? undefined,
    vendorLng: vendorLng ?? undefined,
    distance: distanceMetres ?? undefined,
    lat: parsed.data.employeeLat,
    lng: parsed.data.employeeLng,
    remarks: parsed.data.remarks ?? undefined,
    meetingNotes: parsed.data.meetingNotes ?? undefined,
    orderValue: parsed.data.orderValue ?? undefined,
    nextFollowUp: parsed.data.nextFollowUp ?? undefined,
    visitStatus,
    status: geoStatus,
    invalidReason: invalidReason ?? undefined,
  }).returning();

  res.status(201).json(fmtVisit({ ...visit, vendorName: vendor.name, vendorCode: vendor.vendorCode, employeeName: null, employeeCode: null }));
});

router.get("/visits/summary", protect, async (req, res): Promise<void> => {
  const query = GetVisitSummaryQueryParams.safeParse(req.query);
  if (!query.success) {
    res.status(400).json({ error: query.error.message });
    return;
  }

  const date = query.data.date ?? new Date().toISOString().split("T")[0];
  const employeeId = query.data.employeeId;

  const rows = await db.select().from(visitsTable).where(
    and(
      eq(visitsTable.visitDate, date),
      employeeId != null ? eq(visitsTable.employeeId, employeeId) : undefined
    )
  );

  const att = employeeId != null ? await db.select().from(attendanceTable).where(
    and(
      eq(attendanceTable.employeeId, employeeId),
      eq(attendanceTable.date, date)
    )
  ) : [];

  res.json({
    date,
    employeeId: employeeId ?? null,
    totalVisits: rows.length,
    validVisits: rows.filter((v) => v.status === "Valid").length,
    invalidVisits: rows.filter((v) => v.status === "Invalid").length,
    totalKm: att[0]?.eodKm ?? 0,
    workingHours: att[0]?.workingHours ?? 0,
    ordersCollected: rows.filter((v) => v.orderValue != null).length,
    collectionAmount: rows.reduce((s, v) => s + (v.orderValue ?? 0), 0),
    routeSummary: null,
  });
});

router.get("/visits/:id", protect, async (req, res): Promise<void> => {
  const params = GetVisitParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }

  const [row] = await db.select({
    id: visitsTable.id,
    employeeId: visitsTable.employeeId,
    employeeCode: employeesTable.employeeId,
    employeeName: sql<string>`${employeesTable.firstName} || ' ' || ${employeesTable.lastName}`,
    vendorId: visitsTable.vendorId,
    vendorCode: vendorsTable.vendorCode,
    vendorName: vendorsTable.name,
    visitDate: visitsTable.visitDate,
    visitTime: visitsTable.visitTime,
    checkInTime: visitsTable.checkInTime,
    checkOutTime: visitsTable.checkOutTime,
    selfieUrl: visitsTable.selfieUrl,
    shopPhoto: visitsTable.shopPhoto,
    employeeLat: visitsTable.employeeLat,
    employeeLng: visitsTable.employeeLng,
    vendorLat: visitsTable.vendorLat,
    vendorLng: visitsTable.vendorLng,
    distance: visitsTable.distance,
    lat: visitsTable.lat,
    lng: visitsTable.lng,
    remarks: visitsTable.remarks,
    meetingNotes: visitsTable.meetingNotes,
    orderValue: visitsTable.orderValue,
    nextFollowUp: visitsTable.nextFollowUp,
    visitStatus: visitsTable.visitStatus,
    status: visitsTable.status,
    invalidReason: visitsTable.invalidReason,
    createdAt: visitsTable.createdAt,
  })
    .from(visitsTable)
    .leftJoin(employeesTable, eq(visitsTable.employeeId, employeesTable.id))
    .leftJoin(vendorsTable, eq(visitsTable.vendorId, vendorsTable.id))
    .where(eq(visitsTable.id, params.data.id));

  if (!row) {
    res.status(404).json({ error: "Visit not found" });
    return;
  }

  // Employees can only see their own visit
  if (!isElevated(req.user!.role) && req.user!.employeeId !== row.employeeId) {
    res.status(403).json({ error: "Access Denied" });
    return;
  }

  res.json(fmtVisit(row as any));
});

// ── Visit Check-Out ───────────────────────────────────────────────────────────
const CheckoutVisitBody = z.object({
  employeeLat: z.number().optional(),
  employeeLng: z.number().optional(),
  remarks: z.string().optional(),
});

router.post("/visits/:id/checkout", protect, async (req, res): Promise<void> => {
  const params = GetVisitParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }

  const parsed = CheckoutVisitBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  // Fetch existing visit
  const [existing] = await db.select().from(visitsTable).where(eq(visitsTable.id, params.data.id));
  if (!existing) {
    res.status(404).json({ error: "Visit not found" });
    return;
  }

  // Employees can only check out their own visits
  if (!isElevated(req.user!.role) && req.user!.employeeId !== existing.employeeId) {
    res.status(403).json({ error: "Access Denied" });
    return;
  }

  // Already checked out?
  if (existing.checkOutTime) {
    res.status(400).json({ error: "Visit already checked out" });
    return;
  }

  const now = new Date();
  const [updated] = await db.update(visitsTable)
    .set({
      checkOutTime: now,
      remarks: parsed.data.remarks ?? existing.remarks,
      meetingNotes: existing.meetingNotes // preserve
    })
    .where(eq(visitsTable.id, params.data.id))
    .returning();

  // Fetch joined data for response
  const [row] = await db.select({
    id: visitsTable.id,
    employeeId: visitsTable.employeeId,
    employeeCode: employeesTable.employeeId,
    employeeName: sql<string>`${employeesTable.firstName} || ' ' || ${employeesTable.lastName}`,
    vendorId: visitsTable.vendorId,
    vendorCode: vendorsTable.vendorCode,
    vendorName: vendorsTable.name,
    visitDate: visitsTable.visitDate,
    visitTime: visitsTable.visitTime,
    checkInTime: visitsTable.checkInTime,
    checkOutTime: visitsTable.checkOutTime,
    selfieUrl: visitsTable.selfieUrl,
    shopPhoto: visitsTable.shopPhoto,
    employeeLat: visitsTable.employeeLat,
    employeeLng: visitsTable.employeeLng,
    vendorLat: visitsTable.vendorLat,
    vendorLng: visitsTable.vendorLng,
    distance: visitsTable.distance,
    lat: visitsTable.lat,
    lng: visitsTable.lng,
    remarks: visitsTable.remarks,
    meetingNotes: visitsTable.meetingNotes,
    orderValue: visitsTable.orderValue,
    nextFollowUp: visitsTable.nextFollowUp,
    visitStatus: visitsTable.visitStatus,
    status: visitsTable.status,
    invalidReason: visitsTable.invalidReason,
    createdAt: visitsTable.createdAt,
  })
    .from(visitsTable)
    .leftJoin(employeesTable, eq(visitsTable.employeeId, employeesTable.id))
    .leftJoin(vendorsTable, eq(visitsTable.vendorId, vendorsTable.id))
    .where(eq(visitsTable.id, params.data.id));

  res.json(fmtVisit(row as any));
});

export default router;
