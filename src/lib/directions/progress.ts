import { type LatLon, distanceKm } from "@/lib/places";
import type { DirectionStep } from "./types";

/** Which point in the list is closest to the car? */
export function nearestIndex(points: LatLon[], car: LatLon): number {
  let best = 0;
  points.forEach((point, index) => {
    if (distanceKm(point, car) < distanceKm(points[best], car)) best = index;
  });
  return best;
}

/** The first turn that is still ahead of the car, or null when there is none. */
export function nextStep(line: LatLon[], steps: DirectionStep[], car: LatLon): DirectionStep | null {
  const here = nearestIndex(line, car);
  return steps.find((step) => nearestIndex(line, step) > here) ?? null;
}

/** How far it is to the end, along the road, in km. */
export function roadLeftKm(line: LatLon[], car: LatLon): number {
  const ahead = [car, ...line.slice(nearestIndex(line, car) + 1)];
  return ahead.slice(1).reduce((sum, point, index) => sum + distanceKm(ahead[index], point), 0);
}

/** The direction from one point to the next, in degrees. 0 is north, 90 is east. */
export function bearing(from: LatLon, to: LatLon): number {
  const north = to.lat - from.lat;
  // A degree of longitude is shorter near the poles, so make it fit.
  const east = (to.lon - from.lon) * Math.cos((from.lat * Math.PI) / 180);
  return ((Math.atan2(east, north) * 180) / Math.PI + 360) % 360;
}

/** "350 m" or "12.4 km" */
export function formatDistance(km: number): string {
  return km < 1 ? `${Math.round(km * 100) * 10} m` : `${km.toFixed(1)} km`;
}
