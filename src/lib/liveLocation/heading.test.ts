import { describe, expect, it } from "vitest";
import { nextPosition } from "./heading";

const last = { lat: 64, lon: -22, heading: 90 };
const fix = { lat: 64, lon: -22, heading: null, speed: null, accuracy: 10 };

describe("nextPosition", () => {
  it("uses the GPS direction while driving", () => {
    expect(nextPosition(last, { ...fix, heading: 200, speed: 20 }).heading).toBe(200);
  });

  it("keeps the direction while standing still, even if GPS jumps", () => {
    expect(nextPosition(last, { ...fix, lat: 64.0002, heading: 10, speed: 0 }).heading).toBe(90);
  });

  it("uses the movement when the phone gives no speed", () => {
    expect(nextPosition(last, { ...fix, lat: 64.001 }).heading).toBeCloseTo(0);
  });

  it("ignores movement smaller than the GPS error", () => {
    expect(nextPosition(last, { ...fix, lat: 64.00005 })).toEqual(last);
  });

  it("points north when nothing is known yet", () => {
    expect(nextPosition(null, { ...fix, heading: NaN }).heading).toBe(0);
  });
});
