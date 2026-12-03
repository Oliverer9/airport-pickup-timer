import { describe, expect, it } from "vitest";
import { toDirections } from "./getDirections";
import { bearing, formatDistance, nearestIndex, nextStep, roadLeftKm } from "./progress";

const line = [
  { lat: 64.1, lon: -21.9 },
  { lat: 64.0, lon: -22.2 },
  { lat: 63.98, lon: -22.6 },
];
const steps = line.map((point, index) => ({ ...point, text: `Step ${index}` }));

describe("directions", () => {
  it("turns Mapbox's lon,lat into our lat and lon", () => {
    const result = toDirections({
      code: "Ok",
      routes: [
        {
          geometry: { coordinates: [[-21.9, 64.1], [-22.6, 63.98]] },
          legs: [{ steps: [{ maneuver: { location: [-21.9, 64.1], instruction: "Turn left." } }] }],
        },
      ],
    });
    expect(result.line[0]).toEqual({ lat: 64.1, lon: -21.9 });
    expect(result.steps[0]).toEqual({ lat: 64.1, lon: -21.9, text: "Turn left." });
  });

  it("rejects an answer with no route", () => {
    expect(() => toDirections({ code: "NoRoute", routes: [] })).toThrow();
    expect(() => toDirections("what")).toThrow();
  });

  it("finds the closest point and the next turn", () => {
    expect(nearestIndex(line, { lat: 64.01, lon: -22.19 })).toBe(1);
    expect(nextStep(line, steps, line[0])?.text).toBe("Step 1");
    expect(nextStep(line, steps, line[2])).toBeNull();
  });

  it("measures what is left along the road", () => {
    expect(roadLeftKm(line, line[0])).toBeGreaterThan(roadLeftKm(line, line[1]));
    expect(roadLeftKm(line, line[2])).toBe(0);
  });

  it("works out which way the car points", () => {
    expect(bearing({ lat: 64, lon: -22 }, { lat: 64.1, lon: -22 })).toBeCloseTo(0);
    expect(bearing({ lat: 64, lon: -22 }, { lat: 64, lon: -21.9 })).toBeCloseTo(90);
    expect(bearing({ lat: 64, lon: -22 }, { lat: 64, lon: -22.1 })).toBeCloseTo(270);
  });

  it("writes short distances in metres", () => {
    expect(formatDistance(0.354)).toBe("350 m");
    expect(formatDistance(12.44)).toBe("12.4 km");
  });
});
