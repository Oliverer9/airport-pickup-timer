import { beforeEach, describe, expect, it } from "vitest";
import { clearTripStatuses } from "@/lib/tripStatus";
import { GET, PUT } from "./route";

const ID = "k3x9q2pa7m";

function context(id: string) {
  return { params: Promise.resolve({ id }) };
}

async function get(id = ID) {
  const response = await GET(new Request(`http://test/api/trips/${id}/status`), context(id));
  return { status: response.status, body: await response.json() };
}

async function put(body: unknown, id = ID) {
  const response = await PUT(
    new Request(`http://test/api/trips/${id}/status`, { method: "PUT", body: JSON.stringify(body) }),
    context(id),
  );
  return { status: response.status, body: await response.json() };
}

describe("/api/trips/[id]/status", () => {
  beforeEach(() => clearTripStatuses());

  it("has no status until the passenger taps one", async () => {
    expect(await get()).toEqual({ status: 200, body: { ok: true, status: null } });
  });

  it("stores the passenger's tap and returns it to the driver", async () => {
    const saved = await put({ milestone: "baggage" });
    expect(saved.status).toBe(200);
    expect((await get()).body.status).toMatchObject({ milestone: "baggage" });
  });

  it("keeps each trip separate", async () => {
    await put({ milestone: "curb" });
    expect((await get("zzzzzzzzzz")).body.status).toBeNull();
  });

  it("rejects broken ids and unknown statuses", async () => {
    expect((await get("../../etc")).status).toBe(400);
    expect((await put({ milestone: "on the moon" })).body).toMatchObject({ error: "invalid_milestone" });
    expect((await put("not json at all")).status).toBe(400);
  });
});
