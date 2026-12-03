import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearLocations } from "@/lib/liveLocation/store";
import { DELETE, GET, PUT } from "./route";

const ID = "k3x9q2pa7m";
const KEY = "a".repeat(32);
const OTHER = "b".repeat(32);
const HERE = { lat: 64.1, lon: -21.9, heading: 90 };

const context = (id: string) => ({ params: Promise.resolve({ id }) });
const request = (method: string, body?: unknown) =>
  new Request("http://test/location", { method, body: body === undefined ? undefined : JSON.stringify(body) });

async function get(id = ID) {
  return (await GET(request("GET"), context(id))).json();
}
const put = (body: unknown, id = ID) => PUT(request("PUT", body), context(id));
const stop = (body: unknown) => DELETE(request("DELETE", body), context(ID));

describe("/api/trips/[id]/location", () => {
  beforeEach(() => clearLocations());
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });

  it("shows nothing until the driver shares", async () => {
    expect(await get()).toEqual({ ok: true, location: null });
  });

  it("shows the driver's position, but never the key", async () => {
    await put({ ...HERE, key: KEY });
    const body = await get();
    expect(body.location).toMatchObject(HERE);
    expect(JSON.stringify(body)).not.toContain(KEY);
  });

  it("stops another phone from sending or deleting a position", async () => {
    await put({ ...HERE, key: KEY });
    expect((await put({ ...HERE, lat: 65, key: OTHER })).status).toBe(403);
    expect((await stop({ key: OTHER })).status).toBe(403);
    expect((await get()).location).toMatchObject(HERE);
  });

  it("deletes the position when the driver stops", async () => {
    await put({ ...HERE, key: KEY });
    expect((await stop({ key: KEY })).status).toBe(200);
    expect((await get()).location).toBeNull();
  });

  it("forgets the position after 2 minutes", async () => {
    vi.useFakeTimers();
    await put({ ...HERE, key: KEY });
    vi.advanceTimersByTime(121_000);
    expect((await get()).location).toBeNull();
  });

  it("keeps each trip separate", async () => {
    await put({ ...HERE, key: KEY });
    expect((await get("zzzzzzzzzz")).location).toBeNull();
  });

  it("rejects bad ids, keys and places outside Iceland", async () => {
    expect((await put({ ...HERE, key: KEY }, "../x")).status).toBe(400);
    expect((await put({ ...HERE, key: "short" })).status).toBe(400);
    expect((await put({ ...HERE, lat: 51, key: KEY })).status).toBe(400);
    expect((await put("nothing")).status).toBe(400);
  });

  it("needs Redis on the live site", async () => {
    vi.stubEnv("NODE_ENV", "production");
    expect((await put({ ...HERE, key: KEY })).status).toBe(503);
  });
});
