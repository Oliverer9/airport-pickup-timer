import { NextResponse } from "next/server";
import { type TripStatusResponse, isMilestone, isTripId } from "@/lib/trip";
import { getTripStatus, setTripStatus } from "@/lib/tripStatus";

/**
 * GET /api/trips/k3x9q2pa7m/status        → the passenger's latest milestone (or null)
 * PUT /api/trips/k3x9q2pa7m/status        body: { "milestone": "baggage" }
 *
 * The passenger's phone PUTs when they tap a status; the driver's phone GETs
 * every 15 seconds. Only the milestone is stored: no names, no locations.
 */

type Context = { params: Promise<{ id: string }> };
type ErrorBody = Extract<TripStatusResponse, { ok: false }>;

function error(code: ErrorBody["error"], message: string, status: number) {
  const body: ErrorBody = { ok: false, error: code, message };
  return NextResponse.json(body, { status });
}

export async function GET(_request: Request, { params }: Context) {
  const { id } = await params;
  if (!isTripId(id)) return error("invalid_trip", "This pickup link is broken.", 400);

  try {
    const body: TripStatusResponse = { ok: true, status: await getTripStatus(id) };
    // Never let a browser or CDN cache this: the driver must see new taps.
    return NextResponse.json(body, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return error("unavailable", "Couldn't load your passenger's status right now.", 503);
  }
}

export async function PUT(request: Request, { params }: Context) {
  const { id } = await params;
  if (!isTripId(id)) return error("invalid_trip", "This pickup link is broken.", 400);

  let milestone: unknown;
  try {
    milestone = ((await request.json()) as { milestone?: unknown }).milestone;
  } catch {
    milestone = undefined;
  }
  if (!isMilestone(milestone)) return error("invalid_milestone", "That isn't a known status.", 400);

  try {
    const body: TripStatusResponse = { ok: true, status: await setTripStatus(id, milestone) };
    return NextResponse.json(body);
  } catch {
    return error("unavailable", "Couldn't share your status right now. Try again.", 503);
  }
}
