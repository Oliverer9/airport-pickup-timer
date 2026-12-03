import { NextResponse } from "next/server";
import { type TripStatusResponse, isDriverStep, isMilestone, isTripId } from "@/lib/trip";
import { getDriverStep, getTripStatus, setDriverStep, setTripStatus } from "@/lib/tripStatus";

/**
 * GET /api/trips/k3x9q2pa7m/status   what the passenger and the driver tapped
 * PUT /api/trips/k3x9q2pa7m/status   { "milestone": "baggage" }     from the passenger
 *                                    { "driverStep": "on-the-way" } from the driver
 *
 * Both phones GET every 15 seconds. Only these two steps are stored: no
 * names. Live location has its own route, and only works if the driver turns it on.
 */

type Context = { params: Promise<{ id: string }> };
type ErrorBody = Extract<TripStatusResponse, { ok: false }>;

function error(code: ErrorBody["error"], message: string, status: number) {
  const body: ErrorBody = { ok: false, error: code, message };
  return NextResponse.json(body, { status });
}

async function currentStatus(id: string) {
  const [status, driverStep] = await Promise.all([getTripStatus(id), getDriverStep(id)]);
  const body: TripStatusResponse = { ok: true, status, driverStep };
  // Never let a browser or CDN cache this: both must see new taps.
  return NextResponse.json(body, { headers: { "Cache-Control": "no-store" } });
}

export async function GET(_request: Request, { params }: Context) {
  const { id } = await params;
  if (!isTripId(id)) return error("invalid_trip", "This pickup link is broken.", 400);

  try {
    return await currentStatus(id);
  } catch {
    return error("unavailable", "Couldn't load the latest status right now.", 503);
  }
}

export async function PUT(request: Request, { params }: Context) {
  const { id } = await params;
  if (!isTripId(id)) return error("invalid_trip", "This pickup link is broken.", 400);

  const body = (await request.json().catch(() => null)) as { milestone?: unknown; driverStep?: unknown } | null;
  try {
    if (isMilestone(body?.milestone)) await setTripStatus(id, body.milestone);
    else if (isDriverStep(body?.driverStep)) await setDriverStep(id, body.driverStep);
    else return error("invalid_milestone", "That isn't a known status.", 400);
    return await currentStatus(id);
  } catch {
    return error("unavailable", "Couldn't share your status right now. Try again.", 503);
  }
}
