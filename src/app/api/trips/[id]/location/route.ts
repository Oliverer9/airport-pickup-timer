import { NextResponse } from "next/server";
import { deleteLocation, getLocation, isDriver, saveLocation } from "@/lib/liveLocation/store";
import { type LiveLocationResponse, shareBody, stopBody } from "@/lib/liveLocation/types";
import { isInIceland } from "@/lib/places";
import { isTripId } from "@/lib/trip";

/**
 * GET    /api/trips/k3x9q2pa7m/location   where the driver is, or null
 * PUT    { key, lat, lon, heading }       the driver shares their position
 * DELETE { key }                          the driver stops sharing
 *
 * Only the driver's phone knows `key`.
 */

type Context = { params: Promise<{ id: string }> };
type ErrorBody = Extract<LiveLocationResponse, { ok: false }>;

function send(body: LiveLocationResponse, status = 200) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

function fail(error: ErrorBody["error"], message: string, status: number) {
  return send({ ok: false, error, message }, status);
}

const badTrip = () => fail("invalid_trip", "This pickup link is broken.", 400);
const badData = () => fail("invalid_location", "That isn't a position in Iceland.", 400);
const notDriver = () => fail("not_driver", "Another phone is already sharing this trip.", 403);
const unavailable = () => fail("unavailable", "Live location isn't available right now.", 503);

export async function GET(_request: Request, { params }: Context) {
  const { id } = await params;
  if (!isTripId(id)) return badTrip();
  try {
    return send({ ok: true, location: await getLocation(id) });
  } catch {
    return unavailable();
  }
}

export async function PUT(request: Request, { params }: Context) {
  const { id } = await params;
  if (!isTripId(id)) return badTrip();
  const parsed = shareBody.safeParse(await request.json().catch(() => null));
  if (!parsed.success || !isInIceland(parsed.data)) return badData();
  const { key, ...position } = parsed.data;
  try {
    if (!(await isDriver(id, key))) return notDriver();
    return send({ ok: true, location: await saveLocation(id, position) });
  } catch {
    return unavailable();
  }
}

export async function DELETE(request: Request, { params }: Context) {
  const { id } = await params;
  if (!isTripId(id)) return badTrip();
  const parsed = stopBody.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return badData();
  try {
    if (!(await isDriver(id, parsed.data.key))) return notDriver();
    await deleteLocation(id);
    return send({ ok: true, location: null });
  } catch {
    return unavailable();
  }
}
