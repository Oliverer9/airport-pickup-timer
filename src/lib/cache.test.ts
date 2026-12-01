import { afterEach, describe, expect, it, vi } from "vitest";
import { createCache } from "./cache";

function fakeClock(start = 1_000_000) {
  let time = start;
  return {
    now: () => time,
    advance: (ms: number) => {
      time += ms;
    },
  };
}

describe("createCache", () => {
  it("loads once and serves the cached value until the TTL runs out", async () => {
    const clock = fakeClock();
    const cache = createCache<string>({ ttlMs: 1000, now: clock.now });
    const load = vi.fn().mockResolvedValue("A");

    const first = await cache.getOrLoad("FI615", load);
    expect(first).toMatchObject({ value: "A", hit: false });

    clock.advance(999);
    const second = await cache.getOrLoad("FI615", load);
    expect(second).toMatchObject({ value: "A", hit: true });
    expect(load).toHaveBeenCalledTimes(1);

    clock.advance(1);
    load.mockResolvedValue("B");
    const third = await cache.getOrLoad("FI615", load);
    expect(third).toMatchObject({ value: "B", hit: false });
    expect(load).toHaveBeenCalledTimes(2);
  });

  it("runs only one load when the same key is requested at the same time", async () => {
    const cache = createCache<string>({ ttlMs: 1000 });
    let resolve!: (value: string) => void;
    const load = vi.fn(
      () =>
        new Promise<string>((r) => {
          resolve = r;
        }),
    );

    const a = cache.getOrLoad("FI615", load);
    const b = cache.getOrLoad("FI615", load);
    resolve("A");

    expect(await a).toMatchObject({ value: "A", hit: false });
    expect(await b).toMatchObject({ value: "A", hit: true });
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("does not cache a failed load", async () => {
    const cache = createCache<string>({ ttlMs: 1000 });
    const load = vi
      .fn()
      .mockRejectedValueOnce(new Error("down"))
      .mockResolvedValueOnce("A");

    await expect(cache.getOrLoad("FI615", load)).rejects.toThrow("down");
    expect(await cache.getOrLoad("FI615", load)).toMatchObject({ value: "A" });
    expect(load).toHaveBeenCalledTimes(2);
  });

  it("drops the oldest entry when it is full", async () => {
    const cache = createCache<string>({ ttlMs: 1000, maxEntries: 2 });
    await cache.getOrLoad("a", async () => "a");
    await cache.getOrLoad("b", async () => "b");
    await cache.getOrLoad("c", async () => "c");

    const reload = vi.fn().mockResolvedValue("a2");
    expect(await cache.getOrLoad("a", reload)).toMatchObject({ hit: false });
    expect(reload).toHaveBeenCalledTimes(1);
  });
});

describe("createCache with Redis (shared)", () => {
  /** A pretend Upstash: answers SET and GET from a Map, like the real REST API. */
  function fakeUpstash() {
    const data = new Map<string, string>();
    return vi.fn(async (_url: string, init: RequestInit) => {
      const [command, key, value] = JSON.parse(String(init.body)) as string[];
      if (command === "SET") data.set(key, value);
      return new Response(JSON.stringify({ result: command === "GET" ? (data.get(key) ?? null) : "OK" }));
    });
  }

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("lets two server instances share one load", async () => {
    vi.stubEnv("KV_REST_API_URL", "https://fake.upstash.io");
    vi.stubEnv("KV_REST_API_TOKEN", "test-token");
    vi.stubGlobal("fetch", fakeUpstash());

    // Two caches with the same name = two Vercel instances of our server.
    const serverA = createCache<string>({ ttlMs: 60_000, shared: "flight" });
    const serverB = createCache<string>({ ttlMs: 60_000, shared: "flight" });
    const load = vi.fn().mockResolvedValue("FI615 data");

    expect(await serverA.getOrLoad("FI615", load)).toMatchObject({ hit: false });
    await new Promise((resolve) => setTimeout(resolve, 0)); // let the save to Redis finish
    expect(await serverB.getOrLoad("FI615", load)).toMatchObject({ value: "FI615 data", hit: true });
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("still works when Redis is down", async () => {
    vi.stubEnv("KV_REST_API_URL", "https://fake.upstash.io");
    vi.stubEnv("KV_REST_API_TOKEN", "test-token");
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("network down")));

    const cache = createCache<string>({ ttlMs: 60_000, shared: "flight" });
    expect(await cache.getOrLoad("FI615", async () => "A")).toMatchObject({ value: "A", hit: false });
  });
});
