import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearFlightCache } from "@/lib/flight/getFlight";
import { GET } from "./route";

async function call(number: string) {
  const response = await GET(new Request(`http://test/api/flight/${number}`), {
    params: Promise.resolve({ number }),
  });
  return { status: response.status, body: await response.json() };
}

describe("GET /api/flight/[number] with mock data", () => {
  beforeEach(() => {
    vi.stubEnv("FLIGHT_API_KEY", "");
  });
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("returns a known flight", async () => {
    const { status, body } = await call("fi 615");
    expect(status).toBe(200);
    expect(body).toMatchObject({ ok: true, source: "mock", flight: { number: "FI615" } });
  });

  it("returns 400 for something that isn't a flight number", async () => {
    const { status, body } = await call("hello");
    expect(status).toBe(400);
    expect(body).toMatchObject({ ok: false, error: "invalid_number" });
  });

  it("returns 404 for an unknown flight", async () => {
    const { status, body } = await call("FI1");
    expect(status).toBe(404);
    expect(body).toMatchObject({ ok: false, error: "not_found" });
  });
});

describe("GET /api/flight/[number] with live data", () => {
  beforeEach(() => {
    vi.stubEnv("FLIGHT_API_KEY", "test-key");
    clearFlightCache();
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  function kefArrival(number: string, from: string) {
    return {
      flight_date: "2026-12-01",
      flight_status: "active",
      departure: { airport: from, iata: from, scheduled: "2026-12-01T05:00:00+00:00" },
      arrival: { airport: "Keflavik", iata: "KEF", scheduled: "2026-12-01T13:00:00+00:00" },
      airline: { name: "Icelandair" },
      flight: { iata: number },
    };
  }

  /** Answers the "all KEF arrivals" call with FI615 and FI205, and single-flight calls with nothing. */
  function stubAviationstack() {
    const fetchMock = vi.fn(async (url: URL) => {
      const data = url.searchParams.get("arr_iata") === "KEF" ? [kefArrival("FI615", "JFK"), kefArrival("FI205", "CPH")] : [];
      return new Response(JSON.stringify({ data }));
    });
    vi.stubGlobal("fetch", fetchMock);
    return fetchMock;
  }

  it("serves many flights from one call for all KEF arrivals", async () => {
    const fetchMock = stubAviationstack();

    const first = await call("FI615");
    const second = await call("FI205");
    const again = await call("FI615");

    expect(first.body).toMatchObject({ ok: true, source: "live", flight: { number: "FI615" } });
    expect(second.body).toMatchObject({ ok: true, flight: { number: "FI205", origin: { iata: "CPH" } } });
    expect(again.body).toMatchObject({ ok: true });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0].searchParams.get("arr_iata")).toBe("KEF");
  });

  it("looks up a flight on its own only when it isn't in the KEF list, and caches 'not found'", async () => {
    const fetchMock = stubAviationstack();

    expect((await call("SK595")).status).toBe(404);
    expect((await call("SK595")).status).toBe(404);
    // 1 call for the KEF list + 1 for SK595, then both are cached.
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[1][0].searchParams.get("flight_iata")).toBe("SK595");
  });

  it("returns 429 with a friendly message when the limit is reached", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ error: { code: "usage_limit_reached", message: "x" } })),
      ),
    );

    const { status, body } = await call("FI205");
    expect(status).toBe(429);
    expect(body).toMatchObject({ ok: false, error: "rate_limited" });
  });
});

describe("GET /api/flight/[number] on the public site (production)", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("never falls back to mock data, even without a key", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("FLIGHT_API_KEY", "");
    vi.stubEnv("FLIGHT_API_MOCK", "1");
    clearFlightCache();
    vi.spyOn(console, "error").mockImplementation(() => {});

    const { status, body } = await call("FI615");
    expect(status).toBe(502);
    expect(body).toMatchObject({ ok: false, error: "upstream_error" });
  });
});
