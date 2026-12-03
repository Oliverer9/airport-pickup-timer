import type { LatLon } from "@/lib/places";

export type DirectionStep = LatLon & { text: string };
export type Directions = { line: LatLon[]; steps: DirectionStep[]; source: "live" | "mock" };

/** What GET /api/directions returns. */
export type DirectionsResponse =
  | { ok: true; directions: Directions }
  | { ok: false; error: "invalid_location" | "rate_limited" | "upstream_error"; message: string };
