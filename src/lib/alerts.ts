/**
 * When should we alert the driver? Browser-safe and easy to test: compare
 * what we knew last time with what we know now, and return a message only
 * when something changed that the driver must act on.
 *
 * The concept: "sends an alert if the flight is delayed". We also alert
 * when it's time to leave, and when the flight is cancelled.
 */

import type { FlightStatus } from "@/lib/flight/types";
import type { LeavePhase } from "@/lib/leaveTime";
import { formatClock } from "@/lib/trip";

export type AlertSnapshot = {
  flight: string;
  status: FlightStatus;
  delayMinutes: number;
  leavePhase: LeavePhase | null;
  leaveAt: Date | null;
};

export type DriverAlert = { title: string; body: string };

/** A delay has to grow by this much before we alert again, so small updates don't nag. */
export const DELAY_STEP_MINUTES = 10;

export function alertFor(previous: AlertSnapshot | null, next: AlertSnapshot): DriverAlert | null {
  // The first snapshot is what the driver sees on screen when the page opens: nothing to alert.
  if (!previous || previous.flight !== next.flight) return null;

  const cancelled = (status: FlightStatus) => status === "cancelled" || status === "diverted";
  if (cancelled(next.status) && !cancelled(previous.status)) {
    return {
      title: `${next.flight} is ${next.status}`,
      body: "Don't leave yet. Contact your passenger or the airline.",
    };
  }

  if (next.delayMinutes >= 15 && next.delayMinutes - previous.delayMinutes >= DELAY_STEP_MINUTES) {
    return {
      title: `${next.flight} is delayed ${next.delayMinutes} min`,
      body: next.leaveAt ? `Leave home at ${formatClock(next.leaveAt)} instead.` : "Your pickup time has moved.",
    };
  }

  if (next.leavePhase === "now" && previous.leavePhase !== "now" && previous.leavePhase !== "late") {
    return { title: "Time to leave", body: `Leave now to meet ${next.flight} at Keflavík.` };
  }

  return null;
}
