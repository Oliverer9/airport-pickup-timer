"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { Directions, DirectionsResponse } from "@/lib/directions/types";
import { nearestIndex } from "@/lib/directions/progress";
import { type LatLon, distanceKm } from "@/lib/places";
import { nextPosition } from "./heading";
import type { CarPosition, LiveLocation, LiveLocationResponse } from "./types";

const SEND_MS = 5000;
export const POLL_MS = 5000;

/** This phone's own secret for a trip. Made once, kept on this phone, never in a link. */
function ownKey(tripId: string): string {
  const name = `apt-driver-${tripId}`;
  try {
    const saved = localStorage.getItem(name);
    if (saved) return saved;
  } catch {
    // Storage is blocked: the key below works until the page is closed.
  }
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  const key = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  try {
    localStorage.setItem(name, key);
  } catch {
    // See above.
  }
  return key;
}

/** Follows this phone's GPS while `active`. Nothing is sent anywhere from here. */
export function useGps(active: boolean): { car: CarPosition | null; error: string; retry: () => void } {
  const [car, setCar] = useState<CarPosition | null>(null);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!active) {
      setCar(null);
      setError("");
      return;
    }
    if (!("geolocation" in navigator)) {
      setError("This browser can't find your location.");
      return;
    }
    let last: CarPosition | null = null; // kept even if GPS drops out for a moment
    const watch = navigator.geolocation.watchPosition(
      ({ coords }) => {
        setError("");
        const { latitude: lat, longitude: lon, heading, speed, accuracy } = coords;
        last = nextPosition(last, { lat, lon, heading, speed, accuracy });
        setCar(last);
      },
      (problem) => {
        setCar(null); // never show or send an old place as if it were live
        setError(
          problem.code === problem.PERMISSION_DENIED
            ? "Your phone didn't let us use your location. Check that Location Services is on, and that your browser and this site may use it. Then tap Try again. If that doesn't help, reload the page."
            : "We lost your location. We'll keep trying.",
        );
      },
      { enableHighAccuracy: true, maximumAge: 2000, timeout: 20_000 },
    );

    // Keep the screen on, because GPS stops when the phone locks.
    let lock: WakeLockSentinel | null = null;
    let ended = false;
    const keepAwake = async () => {
      if (document.visibilityState !== "visible" || !("wakeLock" in navigator)) return;
      try {
        const got = await navigator.wakeLock.request("screen");
        if (ended) await got.release();
        else lock = got;
      } catch {
        // For example low battery. The driver can keep the screen on themselves.
      }
    };
    keepAwake();
    document.addEventListener("visibilitychange", keepAwake);
    return () => {
      ended = true;
      navigator.geolocation.clearWatch(watch);
      document.removeEventListener("visibilitychange", keepAwake);
      lock?.release().catch(() => {});
    };
  }, [active, attempt]);

  const retry = useCallback(() => {
    setError("");
    setAttempt((before) => before + 1); // starts the GPS again
  }, []);

  return { car, error, retry };
}

/** Sends the car's position every 5 seconds while `sharing`, and deletes it when that stops. */
export function useSendLocation(tripId: string, car: CarPosition | null, sharing: boolean): string {
  const [error, setError] = useState("");
  const newest = useRef(car);
  useEffect(() => {
    newest.current = car;
  }, [car]);

  useEffect(() => {
    if (!sharing) return;
    const url = `/api/trips/${tripId}/location`;
    const key = ownKey(tripId);
    const headers = { "Content-Type": "application/json" };
    let stopped = false;
    let sending: Promise<void> | null = null;

    async function send(position: CarPosition) {
      try {
        const response = await fetch(url, { method: "PUT", headers, body: JSON.stringify({ ...position, key }) });
        const body = (await response.json()) as LiveLocationResponse;
        if (!stopped) setError(body.ok ? "" : body.message);
      } catch {
        if (!stopped) setError("Your passenger can't see your newest position. We'll keep trying.");
      }
    }
    function tick() {
      if (sending || stopped || !newest.current) return;
      sending = send(newest.current).finally(() => {
        sending = null;
      });
    }
    const remove = () =>
      fetch(url, { method: "DELETE", headers, body: JSON.stringify({ key }), keepalive: true }).catch(() => {
        // Offline: the server forgets the position by itself after 2 minutes.
      });

    tick();
    const timer = setInterval(tick, SEND_MS);
    window.addEventListener("pagehide", remove);
    return () => {
      stopped = true;
      clearInterval(timer);
      window.removeEventListener("pagehide", remove);
      setError("");
      // Wait for a position that is on its way, or it could arrive after the delete.
      if (sending) sending.then(remove);
      else remove();
    };
  }, [tripId, sharing]);

  return error;
}

/** The driver's shared position, for the passenger. Asks every 5 seconds while the page is open. */
export function useDriverLocation(tripId: string, active: boolean): { location: LiveLocation | null; error: string } {
  const [location, setLocation] = useState<LiveLocation | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!active || !tripId) {
      setLocation(null);
      return;
    }
    let cancelled = false;
    async function load() {
      if (document.visibilityState !== "visible") return;
      try {
        const response = await fetch(`/api/trips/${tripId}/location`, { cache: "no-store" });
        const body = (await response.json()) as LiveLocationResponse;
        if (cancelled) return;
        if (body.ok) {
          setLocation(body.location);
          setError("");
        } else {
          setError(body.message);
        }
      } catch {
        if (!cancelled) setError("You seem to be offline. This position may be old.");
      }
    }
    load();
    const timer = setInterval(load, POLL_MS);
    document.addEventListener("visibilitychange", load);
    return () => {
      cancelled = true;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", load);
    };
  }, [tripId, active]);

  return { location, error };
}

const OFF_ROUTE_KM = 0.3;
const ASK_AGAIN_MS = 30_000;

/** The road to KEF. Asks again when the car leaves the road, at most every 30 seconds. */
export function useDirections(car: LatLon | null): { directions: Directions | null; error: string } {
  const [directions, setDirections] = useState<Directions | null>(null);
  const [error, setError] = useState("");
  const askedAt = useRef(0);

  const ask = useCallback(async (from: LatLon) => {
    askedAt.current = Date.now();
    try {
      const response = await fetch(`/api/directions?lat=${from.lat}&lon=${from.lon}`);
      const body = (await response.json()) as DirectionsResponse;
      if (body.ok) {
        setDirections(body.directions);
        setError("");
      } else {
        setError(body.message);
      }
    } catch {
      setError("Couldn't get directions. Check your connection.");
    }
  }, []);

  useEffect(() => {
    if (!car || Date.now() - askedAt.current < ASK_AGAIN_MS) return;
    const line = directions?.line;
    const away = line ? distanceToLine(line, car) : Infinity;
    if (away > OFF_ROUTE_KM) ask(car);
  }, [car, directions, ask]);

  return { directions, error };
}

/** How far the car is from the road, in km, also between the road's points. */
export function distanceToLine(line: LatLon[], car: LatLon): number {
  const index = nearestIndex(line, car);
  const pieces = [line.slice(index - 1 < 0 ? 0 : index - 1, index + 1), line.slice(index, index + 2)];
  return Math.min(...pieces.filter((piece) => piece.length === 2).map(([a, b]) => distanceToPiece(a, b, car)));
}

function distanceToPiece(a: LatLon, b: LatLon, car: LatLon): number {
  const shrink = Math.cos((car.lat * Math.PI) / 180);
  const x = (b.lon - a.lon) * shrink;
  const y = b.lat - a.lat;
  const length = x * x + y * y;
  const part = length === 0 ? 0 : (((car.lon - a.lon) * shrink * x + (car.lat - a.lat) * y) / length);
  const t = Math.max(0, Math.min(1, part));
  return distanceKm({ lat: a.lat + (b.lat - a.lat) * t, lon: a.lon + (b.lon - a.lon) * t }, car);
}
