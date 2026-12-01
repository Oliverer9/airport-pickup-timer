import { describe, expect, it } from "vitest";
import { type AlertSnapshot, alertFor } from "./alerts";

const base: AlertSnapshot = {
  flight: "FI615",
  status: "active",
  delayMinutes: 0,
  leavePhase: "wait",
  leaveAt: new Date("2026-12-04T17:08:00Z"),
};

describe("alertFor", () => {
  it("stays quiet when the page first opens or nothing changed", () => {
    expect(alertFor(null, { ...base, delayMinutes: 45 })).toBeNull();
    expect(alertFor(base, base)).toBeNull();
  });

  it("alerts when the flight becomes delayed, with the new leave time", () => {
    expect(alertFor(base, { ...base, delayMinutes: 45, leaveAt: new Date("2026-12-04T17:53:00Z") })).toEqual({
      title: "FI615 is delayed 45 min",
      body: "Leave home at 17:53 instead.",
    });
  });

  it("doesn't nag for small changes, but alerts again when the delay grows a lot", () => {
    const delayed = { ...base, delayMinutes: 45 };
    expect(alertFor(delayed, { ...delayed, delayMinutes: 50 })).toBeNull();
    expect(alertFor(delayed, { ...delayed, delayMinutes: 60 })?.title).toBe("FI615 is delayed 60 min");
  });

  it("alerts once when it's time to leave", () => {
    expect(alertFor({ ...base, leavePhase: "soon" }, { ...base, leavePhase: "now" })?.title).toBe("Time to leave");
    expect(alertFor({ ...base, leavePhase: "now" }, { ...base, leavePhase: "now" })).toBeNull();
    expect(alertFor({ ...base, leavePhase: "late" }, { ...base, leavePhase: "now" })).toBeNull();
  });

  it("alerts when the flight is cancelled", () => {
    expect(alertFor(base, { ...base, status: "cancelled" })?.title).toBe("FI615 is cancelled");
  });
});
