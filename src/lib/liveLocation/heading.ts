import { bearing } from "@/lib/directions/progress";
import { type LatLon, distanceKm } from "@/lib/places";
import type { CarPosition } from "./types";

/** What the phone's GPS tells us. Phones often leave out speed or heading. */
export type GpsFix = LatLon & { heading: number | null; speed: number | null; accuracy: number };

const WALKING_SPEED = 1.5; // metres per second
const DRIVING_SPEED = 3;

/**
 * Where the car is and which way it points.
 * - Driving: the GPS's own direction is best.
 * - Standing still: GPS jumps around, so keep the old direction.
 * - No speed from the phone: use the way the car moved, if it moved further
 *   than the GPS can be wrong.
 */
export function nextPosition(last: CarPosition | null, fix: GpsFix): CarPosition {
  const point = { lat: fix.lat, lon: fix.lon };
  const known = fix.heading !== null && !Number.isNaN(fix.heading) ? fix.heading : null;
  if (known !== null && fix.speed !== null && fix.speed >= DRIVING_SPEED) return { ...point, heading: known };
  if (!last) return { ...point, heading: known ?? 0 };
  if (fix.speed !== null && fix.speed < WALKING_SPEED) return { ...point, heading: last.heading };

  const needed = Math.max(5, Math.min(fix.accuracy, 30)) / 1000;
  return distanceKm(last, point) > needed ? { ...point, heading: bearing(last, point) } : last;
}
