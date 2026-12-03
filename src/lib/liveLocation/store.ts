import "server-only";
import { createHash } from "node:crypto";
import { redis, redisConfigured, redisGetJson, redisSetJson } from "@/lib/redis";
import type { CarPosition, LiveLocation } from "./types";

/**
 * Keeps the driver's newest position, only while they choose to share it.
 * There is no history: each position replaces the last one, and the last one
 * is deleted after 2 minutes, or as soon as the driver stops sharing.
 */

export const LOCATION_TTL_SECONDS = 2 * 60;
const KEY_TTL_SECONDS = 24 * 60 * 60;

const memory = new Map<string, { value: unknown; expiresAt: number }>();
const locationKey = (id: string) => `trip:${id}:location`;
const ownerKey = (id: string) => `trip:${id}:owner`;

/** On the live site we need Redis: each server there has its own memory. */
function inRedis(): boolean {
  if (redisConfigured()) return true;
  if (process.env.NODE_ENV === "production") throw new Error("Live location needs Redis.");
  return false;
}

function readMemory(key: string): unknown {
  const entry = memory.get(key);
  return entry && entry.expiresAt > Date.now() ? entry.value : null;
}

/**
 * The first phone to share a trip owns it for 24 hours. Other phones can't
 * send a position. We store a hash of the secret, not the secret.
 */
export async function isDriver(id: string, secret: string): Promise<boolean> {
  const hash = createHash("sha256").update(secret).digest("hex");
  if (inRedis()) {
    // NX: only save if nobody has claimed this trip.
    await redis(["SET", ownerKey(id), hash, "NX", "EX", KEY_TTL_SECONDS]);
    return (await redis(["GET", ownerKey(id)])) === hash;
  }
  if (!readMemory(ownerKey(id))) {
    memory.set(ownerKey(id), { value: hash, expiresAt: Date.now() + KEY_TTL_SECONDS * 1000 });
  }
  return readMemory(ownerKey(id)) === hash;
}

export async function getLocation(id: string): Promise<LiveLocation | null> {
  if (inRedis()) return redisGetJson<LiveLocation>(locationKey(id));
  return readMemory(locationKey(id)) as LiveLocation | null;
}

export async function saveLocation(id: string, position: CarPosition): Promise<LiveLocation> {
  const location: LiveLocation = { ...position, updatedAt: new Date().toISOString() };
  if (inRedis()) await redisSetJson(locationKey(id), location, LOCATION_TTL_SECONDS);
  else memory.set(locationKey(id), { value: location, expiresAt: Date.now() + LOCATION_TTL_SECONDS * 1000 });
  return location;
}

export async function deleteLocation(id: string): Promise<void> {
  if (inRedis()) await redis(["DEL", locationKey(id)]);
  else memory.delete(locationKey(id));
}

/** For tests only. */
export function clearLocations() {
  memory.clear();
}
