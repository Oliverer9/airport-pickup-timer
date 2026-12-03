"use client";

/**
 * React hooks used by the driver and passenger pages. Browser code only.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { type CreativeSettings, creativeFlight, creativeNow, useCreative } from "@/lib/creativeMode";
import type { DriveResponse } from "@/lib/drive/types";
import type { Flight, FlightErrorCode, FlightProvider, FlightResponse } from "@/lib/flight/types";
import type { PickupPoint } from "@/lib/pickupPoints/types";
import { type DriverStep, type Milestone, type TripStatusResponse, isMilestone } from "@/lib/trip";

/**
 * The current time, updated every second. null until the page has loaded in
 * the browser. Creative Mode (development only) can move or pause it.
 */
export function useNow(): number | null {
  const { settings } = useCreative();
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  if (now === null) return null;
  return settings.enabled ? creativeNow(settings) : now;
}

export type FlightState =
  | { kind: "loading" }
  | { kind: "ok"; flight: Flight; source: "live" | "mock"; provider: FlightProvider; fetchedAt: string }
  | { kind: "error"; error: FlightErrorCode | "network"; message: string };

/** Our server reads the airport's feed every 2 minutes, so asking more often is pointless. */
const REFRESH_MS = 2 * 60 * 1000;

/** Loads a flight from our own API (never AviationStack directly) and refreshes it every 2 minutes. */
export function useFlight(number: string): { state: FlightState; retry: () => void } {
  const { settings } = useCreative();
  const [state, setState] = useState<FlightState>({ kind: "loading" });

  const load = useCallback(async () => {
    try {
      const response = await fetch(`/api/flight/${encodeURIComponent(number)}`);
      const body = (await response.json()) as FlightResponse;
      setState(
        body.ok
          ? { kind: "ok", flight: body.flight, source: body.source, provider: body.provider, fetchedAt: body.fetchedAt }
          : { kind: "error", error: body.error, message: body.message },
      );
    } catch {
      setState({
        kind: "error",
        error: "network",
        message: "Couldn't reach the server. Check your connection and try again.",
      });
    }
  }, [number]);

  useEffect(() => {
    load();
    const timer = setInterval(load, REFRESH_MS);
    return () => clearInterval(timer);
  }, [load]);

  const retry = useCallback(() => {
    setState({ kind: "loading" });
    load();
  }, [load]);

  return { state: settings.enabled ? creativeState(number, state, settings) : state, retry };
}

/** What Creative Mode (development only) shows instead of the real flight. */
function creativeState(number: string, real: FlightState, settings: CreativeSettings): FlightState {
  if (settings.api === "loading") return { kind: "loading" };
  if (settings.api === "offline") {
    return { kind: "error", error: "network", message: "Creative Mode: simulated offline flight service." };
  }
  if (settings.api === "error") {
    return { kind: "error", error: "upstream_error", message: "Creative Mode: simulated flight API failure." };
  }
  if (settings.mode === "live" && real.kind !== "ok") return real;
  return {
    kind: "ok",
    flight: creativeFlight(number, real.kind === "ok" ? real.flight : null, settings),
    source: "mock",
    provider: "mock",
    fetchedAt: new Date().toISOString(),
  };
}

export type DriveState =
  | { kind: "idle" }
  | { kind: "loading" }
  | { kind: "ok"; data: Extract<DriveResponse, { ok: true }> }
  | { kind: "error"; message: string };

/** Traffic changes, and our server caches drive times for 5 minutes. */
const DRIVE_REFRESH_MS = 5 * 60 * 1000;

/**
 * Drive time from `from` to KEF, from our own /api/drive. Does nothing until
 * there is a location. The location is sent to our server to plan the drive, but never
 * put in the page's URL, because the URL is the link the passenger gets.
 */
export function useDrive(from: { lat: number; lon: number } | null): DriveState {
  const { settings } = useCreative();
  const [state, setState] = useState<DriveState>({ kind: "idle" });
  const lat = from?.lat;
  const lon = from?.lon;

  const load = useCallback(async () => {
    if (lat === undefined || lon === undefined) return;
    try {
      const response = await fetch(`/api/drive?lat=${lat}&lon=${lon}`);
      const body = (await response.json()) as DriveResponse;
      setState(body.ok ? { kind: "ok", data: body } : { kind: "error", message: body.message });
    } catch {
      setState({ kind: "error", message: "Couldn't reach the server. Check your connection and try again." });
    }
  }, [lat, lon]);

  useEffect(() => {
    if (lat === undefined || lon === undefined) {
      setState({ kind: "idle" });
      return;
    }
    setState({ kind: "loading" });
    load();
    const timer = setInterval(load, DRIVE_REFRESH_MS);
    return () => clearInterval(timer);
  }, [lat, lon, load]);

  // Creative Mode (development only): a made-up drive time.
  if (settings.enabled && settings.driveMinutes !== null) {
    return {
      kind: "ok",
      data: {
        ok: true,
        drive: { durationMinutes: settings.driveMinutes, distanceKm: 0, source: "mock" },
        weather: null,
        weatherDelay: { extraPercent: 0, reasons: [] },
        adjustedDurationMinutes: settings.driveMinutes,
        warnings: [],
      },
    };
  }
  return state;
}

/**
 * The pickup points from the CMS. null while loading. If they can't be
 * loaded the list is empty, and the driver picks a door instead.
 */
export function usePickupPoints(): PickupPoint[] | null {
  const [points, setPoints] = useState<PickupPoint[] | null>(null);
  useEffect(() => {
    let cancelled = false;
    fetch("/api/pickup-points", { cache: "no-store" })
      .then((response) => response.json() as Promise<{ ok: boolean; points: PickupPoint[] }>)
      .then((body) => !cancelled && setPoints(body.ok ? body.points : []))
      .catch(() => !cancelled && setPoints([]));
    return () => {
      cancelled = true;
    };
  }, []);
  return points;
}

/** Where to meet, in words: the pickup point's name, "Door 4", or "". */
export function meetingPlace(trip: { door: string }, point: PickupPoint | undefined): string {
  return point?.name ?? (trip.door ? `Door ${trip.door}` : "");
}

/** How often the driver's page asks for the passenger's latest status. */
const STATUS_POLL_MS = 15 * 1000;

/**
 * The milestone the passenger has tapped, shared between the passenger's
 * and the driver's phones through our server (/api/trips/[id]/status).
 *
 * - The passenger calls `update()` when they tap: it saves straight away on
 *   screen and sends it to the server. If that fails, it goes back and
 *   `shareError` says so.
 * - The driver's page asks the server every 15 seconds, and again as soon
 *   as the page is shown (for example when they unlock their phone).
 *
 * The driver's own steps ("I'm on my way") go the other way, with `updateDriver()`.
 *
 * Old links without a trip id fall back to localStorage, which only works
 * between tabs in one browser.
 */
export function useSharedMilestone(trip: { id: string; flight: string }) {
  const { settings, edit } = useCreative();
  const [milestone, setMilestone] = useState<Milestone | null>(null);
  const [driverStep, setDriverStep] = useState<DriverStep>("home");
  const [shareError, setShareError] = useState("");
  const { id, flight } = trip;
  // Counts taps. An answer we asked for before a tap is old, so it must not undo the tap.
  const taps = useRef(0);

  // --- With a trip id: the server ---------------------------------------
  useEffect(() => {
    if (!id) return;
    let cancelled = false;

    async function load() {
      const tapsBefore = taps.current;
      try {
        const response = await fetch(`/api/trips/${id}/status`, { cache: "no-store" });
        const body = (await response.json()) as TripStatusResponse;
        if (cancelled || !body.ok || taps.current !== tapsBefore) return;
        setMilestone(body.status?.milestone ?? null);
        setDriverStep(body.driverStep);
      } catch {
        // Offline for a moment: keep showing the last status and try again on the next tick.
      }
    }

    load();
    const timer = setInterval(load, STATUS_POLL_MS);
    const onVisible = () => {
      if (document.visibilityState === "visible") load();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      cancelled = true;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [id]);

  // --- Without a trip id: localStorage (old links) ------------------------
  const storageKey = `apt-milestone-${flight}`;
  useEffect(() => {
    if (id) return;
    const read = () => {
      try {
        const value = localStorage.getItem(storageKey);
        setMilestone(isMilestone(value) ? value : null);
      } catch {
        // Storage can be blocked (private mode). The page still works without it.
      }
    };
    read();
    // The "storage" event fires when another tab changes the value.
    const onStorage = (event: StorageEvent) => {
      if (event.key === storageKey) read();
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [id, storageKey]);

  const update = useCallback(
    async (next: Milestone) => {
      // Creative Mode (development only): never send made-up statuses to the server.
      if (settings.enabled) {
        edit({ milestone: next });
        return;
      }

      const before = milestone;
      taps.current += 1;
      setMilestone(next);
      setShareError("");

      if (!id) {
        try {
          localStorage.setItem(storageKey, next);
        } catch {
          // See above.
        }
        return;
      }

      try {
        const response = await fetch(`/api/trips/${id}/status`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ milestone: next }),
        });
        const body = (await response.json()) as TripStatusResponse;
        if (!body.ok) throw new Error(body.message);
      } catch {
        setMilestone(before);
        setShareError("Couldn't send your status to your driver. Check your connection and tap again.");
      } finally {
        taps.current += 1; // also ignore answers asked for while we were saving
      }
    },
    [id, milestone, storageKey, settings.enabled, edit],
  );

  const updateDriver = useCallback(
    async (next: DriverStep) => {
      if (settings.enabled) {
        edit({ driverStep: next });
        return;
      }

      const before = driverStep;
      taps.current += 1;
      setDriverStep(next);
      setShareError("");
      if (!id) return; // old links: only this page knows

      try {
        const response = await fetch(`/api/trips/${id}/status`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ driverStep: next }),
        });
        const body = (await response.json()) as TripStatusResponse;
        if (!body.ok) throw new Error(body.message);
      } catch {
        setDriverStep(before);
        setShareError("Couldn't tell your passenger. Check your connection and tap again.");
      } finally {
        taps.current += 1; // also ignore answers asked for while we were saving
      }
    },
    [id, driverStep, settings.enabled, edit],
  );

  return {
    milestone: (settings.enabled && settings.milestone) || milestone,
    driverStep: (settings.enabled && settings.driverStep) || driverStep,
    update,
    updateDriver,
    shareError,
  };
}
