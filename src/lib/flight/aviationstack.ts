import "server-only";
import { z } from "zod";
import type { Flight, FlightErrorCode, FlightStatus } from "./types";

/**
 * AviationStack client: https://aviationstack.com/documentation
 *
 * Server only. The key is read from FLIGHT_API_KEY and is never sent to
 * the browser or written to logs.
 */

export class FlightApiError extends Error {
  constructor(
    public code: FlightErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "FlightApiError";
  }
}

// --- What AviationStack sends back -----------------------------------------
// Validated with zod, so a changed or broken response fails here with a clear
// error instead of somewhere deep in the UI.

const airportSchema = z.object({
  airport: z.string().nullable(),
  iata: z.string().nullable(),
  terminal: z.string().nullable().optional(),
  gate: z.string().nullable().optional(),
  baggage: z.string().nullable().optional(),
  delay: z.number().nullable().optional(),
  scheduled: z.string().nullable(),
  estimated: z.string().nullable().optional(),
  actual: z.string().nullable().optional(),
});

const flightSchema = z.object({
  flight_date: z.string().nullable(),
  flight_status: z.string().nullable(),
  departure: airportSchema,
  arrival: airportSchema,
  airline: z.object({ name: z.string().nullable() }).nullable(),
  flight: z.object({ iata: z.string().nullable() }),
});

const responseSchema = z.union([
  z.object({ data: z.array(flightSchema) }),
  z.object({ error: z.object({ code: z.string(), message: z.string() }) }),
]);

export type AviationstackFlight = z.infer<typeof flightSchema>;

// --- Mapping to our own Flight type -----------------------------------------

const KNOWN_STATUSES: FlightStatus[] = [
  "scheduled",
  "active",
  "landed",
  "cancelled",
  "incident",
  "diverted",
];

function toStatus(value: string | null): FlightStatus {
  return KNOWN_STATUSES.includes(value as FlightStatus)
    ? (value as FlightStatus)
    : "unknown";
}

export function toFlight(raw: AviationstackFlight, number: string): Flight | null {
  // Without a scheduled arrival time we can't work out when to leave.
  if (!raw.arrival.scheduled) return null;

  return {
    number: raw.flight.iata ?? number,
    airline: raw.airline?.name ?? null,
    status: toStatus(raw.flight_status),
    origin: {
      iata: raw.departure.iata,
      airport: raw.departure.airport,
    },
    arrival: {
      iata: raw.arrival.iata,
      airport: raw.arrival.airport,
      terminal: raw.arrival.terminal ?? null,
      gate: raw.arrival.gate ?? null,
      baggage: raw.arrival.baggage ?? null,
      scheduled: raw.arrival.scheduled,
      estimated: raw.arrival.estimated ?? null,
      actual: raw.arrival.actual ?? null,
      delayMinutes: raw.arrival.delay ?? null,
    },
  };
}

/**
 * A flight number can return several flights (yesterday's, today's, legs to
 * other airports). Prefer the one landing at KEF that is closest to now.
 */
export function pickFlight(
  flights: AviationstackFlight[],
  number: string,
  now = Date.now(),
): Flight | null {
  const mapped = flights
    .map((raw) => toFlight(raw, number))
    .filter((flight): flight is Flight => flight !== null);
  return closestKefFlight(mapped, now);
}

/** Of several flights, the one landing at KEF closest to now (or any, if none land at KEF). */
export function closestKefFlight(flights: Flight[], now = Date.now()): Flight | null {
  const toKef = flights.filter((flight) => flight.arrival.iata === "KEF");
  const candidates = toKef.length > 0 ? toKef : flights;

  const distance = (flight: Flight) =>
    Math.abs(new Date(flight.arrival.scheduled).getTime() - now);
  return [...candidates].sort((a, b) => distance(a) - distance(b))[0] ?? null;
}

// --- The requests ------------------------------------------------------------

const RATE_LIMIT_CODES = ["usage_limit_reached", "rate_limit_reached"];

/** One flight number: used when the flight isn't in the KEF arrivals list. */
export async function fetchFlightFromAviationstack(number: string): Promise<Flight | null> {
  const flights = await requestFlights({ flight_iata: number });
  return pickFlight(flights, number);
}

/**
 * Every flight arriving at KEF around now, in ONE call (up to 100, the most
 * one request returns). Looking flight numbers up in this list means 30
 * people trying 30 different flights cost one API call, not 30.
 */
export async function fetchKefArrivals(): Promise<Flight[]> {
  const flights = await requestFlights({ arr_iata: "KEF", limit: "100" });
  return flights
    .map((raw) => (raw.flight.iata ? toFlight(raw, raw.flight.iata) : null))
    .filter((flight): flight is Flight => flight !== null);
}

async function requestFlights(params: Record<string, string>): Promise<AviationstackFlight[]> {
  const key = process.env.FLIGHT_API_KEY;
  if (!key) {
    throw new FlightApiError("upstream_error", "FLIGHT_API_KEY is not set.");
  }

  // The free plan has historically been HTTP only. Override with
  // FLIGHT_API_BASE_URL if your plan supports HTTPS.
  const base = process.env.FLIGHT_API_BASE_URL ?? "http://api.aviationstack.com/v1";
  const url = new URL(`${base}/flights`);
  url.searchParams.set("access_key", key);
  for (const [name, value] of Object.entries(params)) url.searchParams.set(name, value);

  let response: Response;
  try {
    response = await fetch(url, {
      cache: "no-store", // our own cache decides when to call again
      signal: AbortSignal.timeout(8000),
    });
  } catch {
    throw new FlightApiError("upstream_error", "Could not reach the flight API.");
  }

  if (response.status === 429) {
    throw new FlightApiError("rate_limited", "The flight API rate limit was reached.");
  }

  let body: unknown;
  try {
    body = await response.json();
  } catch {
    throw new FlightApiError("upstream_error", "The flight API sent an unreadable response.");
  }

  const parsed = responseSchema.safeParse(body);
  if (!parsed.success) {
    throw new FlightApiError("upstream_error", "The flight API response had an unexpected shape.");
  }

  if ("error" in parsed.data) {
    const { code } = parsed.data.error;
    if (RATE_LIMIT_CODES.includes(code)) {
      throw new FlightApiError("rate_limited", "The flight API rate limit was reached.");
    }
    // Log the code only: the message or URL could contain the key.
    console.error(`AviationStack error: ${code}`);
    throw new FlightApiError("upstream_error", "The flight API returned an error.");
  }

  return parsed.data.data;
}
