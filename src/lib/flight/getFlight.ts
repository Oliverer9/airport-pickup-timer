import "server-only";
import { createCache } from "@/lib/cache";
import { shouldUseMock } from "@/lib/mockMode";
import { closestKefFlight, fetchFlightFromAviationstack, fetchKefArrivals } from "./aviationstack";
import { getMockFlight } from "./mock";
import type { Flight } from "./types";

/**
 * The one function the rest of the app calls to get a flight.
 *
 * Live data, cheapest first:
 * 1. All KEF arrivals, fetched in one call and shared by every visitor
 *    (and every server instance, through Redis) for 15 minutes.
 * 2. Only if the flight isn't in that list (more than 100 arrivals, or a
 *    flight further ahead), one call for that flight number, also cached.
 *
 * Mock data only while developing and in tests (see mockMode.ts).
 */

const DEFAULT_TTL_SECONDS = 15 * 60;

function ttlMs() {
  const seconds = Number(process.env.FLIGHT_CACHE_TTL_SECONDS);
  return (Number.isFinite(seconds) && seconds > 0 ? seconds : DEFAULT_TTL_SECONDS) * 1000;
}

const arrivalsCache = createCache<Flight[]>({ ttlMs: ttlMs(), shared: "kef-arrivals" });

// `null` (flight not found) is cached too, so typing a wrong number again
// doesn't cost another API call.
const flightCache = createCache<Flight | null>({ ttlMs: ttlMs(), shared: "flight" });

export function usingMockData() {
  return shouldUseMock(process.env.FLIGHT_API_KEY, process.env.FLIGHT_API_MOCK);
}

export async function getFlight(number: string): Promise<{
  flight: Flight | null;
  source: "live" | "mock";
  fetchedAt: Date;
}> {
  if (usingMockData()) {
    return { flight: getMockFlight(number), source: "mock", fetchedAt: new Date() };
  }

  const arrivals = await arrivalsCache.getOrLoad("all", fetchKefArrivals);
  const fromList = closestKefFlight(arrivals.value.filter((flight) => flight.number === number));
  if (fromList) {
    return { flight: fromList, source: "live", fetchedAt: new Date(arrivals.fetchedAt) };
  }

  const single = await flightCache.getOrLoad(number, () => fetchFlightFromAviationstack(number));
  return { flight: single.value, source: "live", fetchedAt: new Date(single.fetchedAt) };
}

/** For tests only. */
export function clearFlightCache() {
  arrivalsCache.clear();
  flightCache.clear();
}
