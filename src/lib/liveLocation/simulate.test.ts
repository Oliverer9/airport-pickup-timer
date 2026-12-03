import { describe, expect, it } from "vitest";
import { carAt, driveProgress } from "./simulate";

const line = [
  { lat: 64, lon: -22 },
  { lat: 64.1, lon: -22 },
  { lat: 64.2, lon: -22 },
];
const PICKUP = new Date("2026-12-04T18:00:00Z");
/** The drive is 45 minutes, so the car leaves 50 minutes before pickup. */
const at = (minutesBefore: number) => driveProgress(PICKUP, 45, PICKUP.getTime() - minutesBefore * 60_000);

describe("the simulated drive", () => {
  it("puts the car on the road", () => {
    expect(carAt(line, 0)).toMatchObject({ lat: 64, lon: -22, heading: 0 });
    expect(carAt(line, 0.5).lat).toBeCloseTo(64.1);
    expect(carAt(line, 1).lat).toBeCloseTo(64.2);
  });

  it("waits until the leave time, drives, and is at KEF before the countdown ends", () => {
    expect(at(51)).toMatchObject({ step: "home", part: 0 });
    expect(at(50)).toMatchObject({ step: "on-the-way", part: 0 });
    expect(at(27.5).part).toBeCloseTo(0.5);
    expect(at(5)).toMatchObject({ step: "at-airport", part: 1 });
    expect(at(0)).toMatchObject({ step: "at-airport", part: 1 });
  });

  it("moves back when there is more time left", () => {
    expect(at(30).part).toBeLessThan(at(25).part);
  });
});
