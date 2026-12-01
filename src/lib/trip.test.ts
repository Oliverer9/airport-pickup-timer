import { describe, expect, it } from "vitest";
import {
  formatClock,
  formatCountdown,
  isTripId,
  newTripId,
  pickupTime,
  tripFromParams,
  tripToQuery,
  walkOutMinutes,
} from "./trip";

describe("tripFromParams / tripToQuery", () => {
  it("round-trips a full trip through the URL", () => {
    const trip = tripFromParams(
      new URLSearchParams(
        "id=k3x9q2pa7m&flight=fi 615&type=international&luggage=checked&driver=Alex Morgan&car=Toyota Prius&colour=Silver&plate=ab 123&door=4",
      ),
    );
    expect(trip).toEqual({
      id: "k3x9q2pa7m",
      flight: "FI615",
      passengerType: "international",
      luggage: "checked",
      driver: "Alex Morgan",
      car: "Toyota Prius",
      colour: "Silver",
      plate: "AB 123",
      door: "4",
    });
    expect(tripFromParams(new URLSearchParams(tripToQuery(trip!)))).toEqual(trip);
  });

  it("rejects a missing or invalid flight number", () => {
    expect(tripFromParams(new URLSearchParams(""))).toBeNull();
    expect(tripFromParams(new URLSearchParams("flight=hello"))).toBeNull();
  });

  it("falls back to safe defaults for unknown values", () => {
    const trip = tripFromParams(new URLSearchParams("flight=FI615&type=alien&door=9&id=../../etc"));
    expect(trip).toMatchObject({ id: "", passengerType: "international", luggage: "checked", door: "" });
  });
});

describe("newTripId", () => {
  it("makes random 10-character ids that pass isTripId", () => {
    const a = newTripId();
    const b = newTripId();
    expect(isTripId(a)).toBe(true);
    expect(a).not.toBe(b);
  });
});

describe("walkOutMinutes / pickupTime", () => {
  it("adds passport control and baggage time", () => {
    expect(walkOutMinutes({ passengerType: "domestic", luggage: "carry-on" })).toBe(10);
    expect(walkOutMinutes({ passengerType: "international", luggage: "checked" })).toBe(45);
  });

  it("puts pickup after the arrival time", () => {
    const pickup = pickupTime("2026-12-04T14:00:00Z", {
      passengerType: "international",
      luggage: "carry-on",
    });
    expect(pickup.toISOString()).toBe("2026-12-04T14:25:00.000Z");
    expect(formatClock(pickup)).toBe("14:25");
  });
});

describe("formatCountdown", () => {
  it("formats minutes and seconds, then hours", () => {
    expect(formatCountdown(522)).toBe("08:42");
    expect(formatCountdown(3900)).toBe("1:05:00");
    expect(formatCountdown(-5)).toBe("00:00");
  });
});
