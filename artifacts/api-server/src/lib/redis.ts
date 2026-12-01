import { createClient } from "redis";
import { logger } from "./logger";

type RedisClient = ReturnType<typeof createClient>;

const RETRY_DELAY_MS = 30_000;

let client: RedisClient | undefined;
let connectionAttempt: Promise<RedisClient | null> | undefined;
let retryAfter = 0;

function redisUrl(): string | null {
  const value = process.env["REDIS_URL"]?.trim();
  return value ? value : null;
}

function discardClient(): void {
  if (client) {
    try {
      client.destroy();
    } catch {
      // The client may already be closed.
    }
  }
  client = undefined;
}

/**
 * Lazily connects to Redis. A missing or unavailable Redis instance always
 * returns null so callers can continue with PostgreSQL unchanged.
 */
export async function getRedisClient(): Promise<RedisClient | null> {
  const url = redisUrl();
  if (!url || Date.now() < retryAfter) return null;
  if (client?.isReady) return client;
  if (connectionAttempt) return connectionAttempt;

  if (!client) {
    client = createClient({
      url,
      commandOptions: { timeout: 1_000 },
      disableOfflineQueue: true,
      socket: {
        connectTimeout: 1_000,
        reconnectStrategy: false,
      },
    });
    // node-redis requires an error listener; never include the URL in logs.
    client.on("error", (error) => {
      logger.debug(
        { error: error.message },
        "Redis client error; using database fallback",
      );
    });
  }

  const pendingClient = client;
  connectionAttempt = pendingClient
    .connect()
    .then(() => {
      logger.info("Redis cache connected");
      return pendingClient;
    })
    .catch((error: Error) => {
      retryAfter = Date.now() + RETRY_DELAY_MS;
      logger.warn(
        { error: error.message },
        "Redis unavailable; using database fallback",
      );
      discardClient();
      return null;
    })
    .finally(() => {
      connectionAttempt = undefined;
    });

  return connectionAttempt;
}

export async function runRedis<T>(
  operation: (redis: RedisClient) => Promise<T>,
): Promise<T | null> {
  const redis = await getRedisClient();
  if (!redis) return null;

  try {
    return await operation(redis);
  } catch (error) {
    retryAfter = Date.now() + RETRY_DELAY_MS;
    logger.warn(
      { error: error instanceof Error ? error.message : "Unknown Redis error" },
      "Redis command failed; using database fallback",
    );
    if (!redis.isReady) discardClient();
    return null;
  }
}
