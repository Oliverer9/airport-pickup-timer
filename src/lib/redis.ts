import "server-only";

/**
 * A tiny Redis client for Upstash (free, and one click to add in Vercel:
 * Storage → Upstash for Redis). Upstash speaks plain HTTPS, so we only need
 * fetch(): POST a Redis command as a JSON array, get `{ result }` back.
 * Docs: https://upstash.com/docs/redis/features/restapi
 *
 * Vercel sets KV_REST_API_URL / KV_REST_API_TOKEN when you add the store;
 * Upstash's own dashboard calls them UPSTASH_REDIS_REST_URL / _TOKEN.
 * We accept both. Without them, redisConfigured() is false and callers fall
 * back to memory, so local development needs no Redis at all.
 */

function config() {
  const url = process.env.KV_REST_API_URL ?? process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.KV_REST_API_TOKEN ?? process.env.UPSTASH_REDIS_REST_TOKEN;
  return url && token ? { url, token } : null;
}

export function redisConfigured(): boolean {
  return config() !== null;
}

/** Runs one Redis command, for example ["GET", "key"]. Throws if Redis can't be reached. */
export async function redis(command: (string | number)[]): Promise<unknown> {
  const settings = config();
  if (!settings) throw new Error("Redis is not configured.");

  const response = await fetch(settings.url, {
    method: "POST",
    headers: { Authorization: `Bearer ${settings.token}` },
    body: JSON.stringify(command),
    cache: "no-store",
    signal: AbortSignal.timeout(3000),
  });
  if (!response.ok) throw new Error(`Redis answered ${response.status}.`);
  const body = (await response.json()) as { result?: unknown; error?: string };
  if (body.error) throw new Error("Redis returned an error.");
  return body.result ?? null;
}

/** Reads a JSON value, or null if the key doesn't exist. */
export async function redisGetJson<T>(key: string): Promise<T | null> {
  const result = await redis(["GET", key]);
  return typeof result === "string" ? (JSON.parse(result) as T) : null;
}

/** Saves a JSON value. With `ttlSeconds`, Redis deletes it after that time. */
export async function redisSetJson(key: string, value: unknown, ttlSeconds?: number): Promise<void> {
  const command: (string | number)[] = ["SET", key, JSON.stringify(value)];
  if (ttlSeconds) command.push("EX", Math.ceil(ttlSeconds));
  await redis(command);
}
