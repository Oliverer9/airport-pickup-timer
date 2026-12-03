import { NextResponse } from "next/server";
import { ApiError } from "@/lib/apiError";
import { getDirections } from "@/lib/directions/getDirections";
import type { DirectionsResponse } from "@/lib/directions/types";
import { isInIceland, parseLatLon } from "@/lib/places";

/** GET /api/directions?lat=64.1466&lon=-21.9426: the road to KEF, for the driver's map. */
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const from = parseLatLon(searchParams.get("lat"), searchParams.get("lon"));
  const send = (body: DirectionsResponse, status = 200) => NextResponse.json(body, { status });

  if (!from || !isInIceland(from)) {
    return send({ ok: false, error: "invalid_location", message: "Directions have to start in Iceland." }, 400);
  }
  try {
    return send({ ok: true, directions: await getDirections(from) });
  } catch (error) {
    if (error instanceof ApiError && error.code === "rate_limited") {
      return send({ ok: false, error: "rate_limited", message: "Directions are busy. Try again in a few minutes." }, 429);
    }
    return send({ ok: false, error: "upstream_error", message: "We couldn't get directions right now." }, 502);
  }
}
