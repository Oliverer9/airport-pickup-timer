"use client";

/**
 * React hooks used by the driver and passenger pages. Browser code only.
 */

import { useCallback, useEffect, useState } from "react";
import type { DriveResponse } from "@/lib/drive/types";
import type { Flight, FlightErrorCode, FlightResponse } from "@/lib/flight/types";
import { type Milestone, type TripStatusResponse, isMilestone } from "@/lib/trip";

/** The current time, updated every second. null until the page has loaded in the browser. */
export function useNow(): number | null {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  return now;
}

export type FlightState =
  | { kind: "loading" }
  | { kind: "ok"; flight: Flight; source: "live" | "mock"; fetchedAt: string }
  | { kind: "error"; error: FlightErrorCode | "network"; message: string };

/** Our server caches each flight for 10 minutes, so asking more often is pointless. */
const REFRESH_MS = 10 * 60 * 1000;

/** Loads a flight from our own API (never AviationStack directly) and refreshes it every 10 minutes. */
export function useFlight(number: string) {
  const [state, setState] = useState<FlightState>({ kind: "loading" });

  const load = useCallback(async () => {
    try {
      const response = await fetch(`/api/flight/${encodeURIComponent(number)}`);
      const body = (await response.json()) as FlightResponse;
      setState(
        body.ok
          ? { kind: "ok", flight: body.flight, source: body.source, fetchedAt: body.fetchedAt }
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

  return { state, retry };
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
 * there is a location. The location stays in this page's memory: it is never
 * put in the URL, because the URL is the link the passenger gets.
 */
export function useDrive(from: { lat: number; lon: number } | null) {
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

  return state;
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
 * Old links without a trip id fall back to localStorage, which only works
 * between tabs in one browser.
 */
export function useSharedMilestone(trip: { id: string; flight: string }) {
  const [milestone, setMilestone] = useState<Milestone | null>(null);
  const [shareError, setShareError] = useState("");
  const { id, flight } = trip;

  // --- With a trip id: the server ---------------------------------------
  useEffect(() => {
    if (!id) return;
    let cancelled = false;

    async function load() {
      try {
        const response = await fetch(`/api/trips/${id}/status`, { cache: "no-store" });
        const body = (await response.json()) as TripStatusResponse;
        if (!cancelled && body.ok) setMilestone(body.status?.milestone ?? null);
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
      const before = milestone;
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
      }
    },
    [id, milestone, storageKey],
  );

  return { milestone, update, shareError };
}
