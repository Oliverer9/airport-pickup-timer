import "server-only";
import { createCache } from "@/lib/cache";
import { shouldUseMock } from "@/lib/mockMode";
import { type LatLon, distanceKm, roundedKey } from "@/lib/places";
import { fetchDriveTimeFromMapbox } from "./mapbox";
import type { DriveTime } from "./types";

/**
 * Drive time from a point to the airport. Mock or live (Mapbox), with the
 * cache in front of live calls. Traffic changes quickly, so the cache is
 * short: 5 minutes.
 */

const driveCache = createCache<DriveTime>({ ttlMs: 5 * 60 * 1000 });

export function usingMockDrive() {
  return shouldUseMock(process.env.MAPBOX_TOKEN, process.env.MAPBOX_MOCK);
}

/**
 * A rough estimate for development: straight-line distance × 1.25 for road
 * curves, at 70 km/h, plus 5 minutes for town driving and parking.
 * Reykjavík → KEF comes out at about 45 minutes, close to the real drive.
 */
export function estimateDriveTime(from: LatLon, to: LatLon): DriveTime {
  const roadKm = distanceKm(from, to) * 1.25;
  return {
    durationMinutes: Math.round((roadKm / 70) * 60) + 5,
    distanceKm: Math.round(roadKm * 10) / 10,
  };
}

export async function getDriveTime(
  from: LatLon,
  to: LatLon,
): Promise<{ drive: DriveTime; source: "live" | "mock" }> {
  if (usingMockDrive()) {
    return { drive: estimateDriveTime(from, to), source: "mock" };
  }

  const key = `${roundedKey(from)}→${roundedKey(to)}`;
  const result = await driveCache.getOrLoad(key, () => fetchDriveTimeFromMapbox(from, to));
  return { drive: result.value, source: "live" };
}

/** For tests only. */
export function clearDriveCache() {
  driveCache.clear();
}
