"use client";

import { useCreative } from "@/lib/creativeMode";
import { bearing } from "@/lib/directions/progress";
import type { Directions } from "@/lib/directions/types";
import { useNow } from "@/lib/hooks";
import { leaveAt } from "@/lib/leaveTime";
import { type LatLon, distanceKm } from "@/lib/places";
import type { DriverStep } from "@/lib/trip";
import { useDirections } from "./hooks";
import type { CarPosition } from "./types";

/**
 * The dev panel's simulated drive (development only). Nothing is sent to the
 * server. The car follows the app's own countdown: it waits in Reykjavík until
 * the leave time, drives, and is parked at KEF when the countdown reaches 0.
 */

export const REYKJAVIK: LatLon = { lat: 64.1466, lon: -21.9426 };

export type DriveProgress = {
  step: DriverStep;
  /** How much of the road the car has driven: 0 is the start, 1 is the end. */
  part: number;
  /** When the car starts to move, and when it is at KEF (ms). */
  leavesAt: number;
  arrivesAt: number;
};

/** Where in the drive the car is at this moment. */
export function driveProgress(pickup: Date, driveMinutes: number, now: number): DriveProgress {
  const leavesAt = leaveAt(pickup, driveMinutes).getTime();
  const arrivesAt = leavesAt + driveMinutes * 60_000;
  const part = Math.max(0, Math.min(1, (now - leavesAt) / (arrivesAt - leavesAt)));
  const step = now < leavesAt ? "home" : now < arrivesAt ? "on-the-way" : "at-airport";
  return { step, part, leavesAt, arrivesAt };
}

/** The place on the road after this part of the drive: 0 is the start, 1 is the end. */
export function carAt(line: LatLon[], part: number): CarPosition {
  const pieces = line.slice(1).map((to, index) => ({ from: line[index], to, km: distanceKm(line[index], to) }));
  const real = pieces.filter(({ km }) => km > 0);
  const total = real.reduce((sum, { km }) => sum + km, 0);
  let left = total * Math.max(0, Math.min(1, part));
  for (const [index, { from, to, km }] of real.entries()) {
    if (left <= km || index === real.length - 1) {
      const t = Math.min(1, left / km);
      return {
        lat: from.lat + (to.lat - from.lat) * t,
        lon: from.lon + (to.lon - from.lon) * t,
        heading: bearing(from, to),
      };
    }
    left -= km;
  }
  return { ...line[0], heading: 0 };
}

export type SimulatedDrive = {
  active: boolean;
  step: DriverStep;
  car: CarPosition | null;
  directions: Directions | null;
  error: string;
};

export function useSimulatedDrive(pickup: Date | null): SimulatedDrive {
  const { settings } = useCreative();
  const now = useNow();
  const minutes = settings.enabled ? settings.simulatedDriveMinutes : null;
  const { directions, error } = useDirections(minutes === null ? null : REYKJAVIK);
  if (minutes === null || now === null || !pickup) {
    return { active: false, step: "home", car: null, directions: null, error: "" };
  }
  const { step, part } = driveProgress(pickup, minutes, now);
  return { active: true, step, car: directions ? carAt(directions.line, part) : null, directions, error };
}
