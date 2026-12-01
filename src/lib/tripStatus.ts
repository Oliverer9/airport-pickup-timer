import "server-only";
import { redisConfigured, redisGetJson, redisSetJson } from "@/lib/redis";
import type { Milestone, TripStatus } from "@/lib/trip";

/**
 * Stores the passenger's latest milestone for each trip, so the driver's
 * phone can see what the passenger tapped on theirs.
 *
 * - On Vercel: Redis, shared by every server instance.
 * - Locally without Redis: memory. Works for two tabs on one computer,
 *   because `npm run dev` is a single server.
 *
 * Statuses are deleted after 24 hours: a pickup is over by then.
 */

const TTL_SECONDS = 24 * 60 * 60;
const memory = new Map<string, { status: TripStatus; expiresAt: number }>();
const key = (id: string) => `trip:${id}:status`;

export async function getTripStatus(id: string): Promise<TripStatus | null> {
  if (redisConfigured()) return redisGetJson<TripStatus>(key(id));

  const entry = memory.get(id);
  if (!entry || entry.expiresAt < Date.now()) return null;
  return entry.status;
}

export async function setTripStatus(id: string, milestone: Milestone): Promise<TripStatus> {
  const status: TripStatus = { milestone, updatedAt: new Date().toISOString() };
  if (redisConfigured()) {
    await redisSetJson(key(id), status, TTL_SECONDS);
  } else {
    memory.set(id, { status, expiresAt: Date.now() + TTL_SECONDS * 1000 });
  }
  return status;
}

/** For tests only. */
export function clearTripStatuses() {
  memory.clear();
}
