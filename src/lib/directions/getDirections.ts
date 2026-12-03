import "server-only";
import { z } from "zod";
import { ApiError, fetchJson } from "@/lib/apiError";
import { createCache } from "@/lib/cache";
import { shouldUseMock } from "@/lib/mockMode";
import { KEF, type LatLon, roundedKey } from "@/lib/places";
import type { Directions } from "./types";

/** The road to KEF and the turns on the way, from Mapbox Directions. */

const lonLat = z.tuple([z.number(), z.number()]);
const responseSchema = z.object({
  code: z.string(),
  routes: z
    .array(
      z.object({
        geometry: z.object({ coordinates: z.array(lonLat).min(2) }),
        legs: z.array(
          z.object({
            steps: z.array(z.object({ maneuver: z.object({ location: lonLat, instruction: z.string() }) })),
          }),
        ),
      }),
    )
    .optional(),
});

const toPoint = ([lon, lat]: [number, number]): LatLon => ({ lat, lon });

export function toDirections(body: unknown): Directions {
  const parsed = responseSchema.safeParse(body);
  const route = parsed.success && parsed.data.code === "Ok" ? parsed.data.routes?.[0] : undefined;
  if (!route) throw new ApiError("upstream_error", "Mapbox sent no route we can use.");
  return {
    line: route.geometry.coordinates.map(toPoint),
    steps: route.legs.flatMap((leg) =>
      leg.steps.map(({ maneuver }) => ({ ...toPoint(maneuver.location), text: maneuver.instruction })),
    ),
    source: "live",
  };
}

/** Development only: a few points along the road, so the map works without a key. */
function mockDirections(from: LatLon): Directions {
  const bend: LatLon = { lat: 64.0595, lon: -21.9425 };
  const coast: LatLon = { lat: 64.0169, lon: -22.1733 };
  const town: LatLon = { lat: 63.9617, lon: -22.4479 };
  return {
    line: [from, bend, coast, town, KEF],
    steps: [
      { ...from, text: "Drive south." },
      { ...bend, text: "Turn right onto Reykjanesbraut." },
      { ...town, text: "Follow the signs to the airport." },
      { ...KEF, text: "You have arrived." },
    ],
    source: "mock",
  };
}

async function fetchDirections(from: LatLon): Promise<Directions> {
  const token = process.env.MAPBOX_TOKEN;
  if (!token) throw new ApiError("upstream_error", "MAPBOX_TOKEN is not set.");
  const url = new URL(
    `https://api.mapbox.com/directions/v5/mapbox/driving-traffic/${from.lon},${from.lat};${KEF.lon},${KEF.lat}`,
  );
  url.searchParams.set("access_token", token);
  url.searchParams.set("geometries", "geojson");
  url.searchParams.set("overview", "full");
  url.searchParams.set("steps", "true");
  return toDirections(await fetchJson(url, "Mapbox"));
}

// In memory only: the key holds a rounded location, so it doesn't go to Redis.
const cache = createCache<Directions>({ ttlMs: 5 * 60 * 1000, maxEntries: 100 });

export async function getDirections(from: LatLon): Promise<Directions> {
  if (shouldUseMock(process.env.MAPBOX_TOKEN, process.env.MAPBOX_MOCK)) return mockDirections(from);
  return (await cache.getOrLoad(roundedKey(from), () => fetchDirections(from))).value;
}
