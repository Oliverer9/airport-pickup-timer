"use client";

import { createContext, useContext, useMemo, useState } from "react";
import type { Flight, FlightStatus } from "@/lib/flight/types";
import type { DriverStep, Milestone } from "@/lib/trip";

export type ApiSimulation = "live" | "loading" | "offline" | "error";
export type CreativeSettings = {
  enabled: boolean;
  mode: "fictional" | "live";
  api: ApiSimulation;
  flightNumber: string;
  airline: string;
  origin: string;
  status: FlightStatus;
  scheduledMinutes: number;
  /** The moment `scheduledMinutes` is counted from, so the countdown keeps moving. */
  startedAt: number;
  delayMinutes: number;
  gate: string;
  baggage: string;
  driveMinutes: number | null;
  milestone: Milestone | null;
  driverStep: DriverStep | null;
  /** How long the simulated drive takes, or null when there is no simulated drive. */
  simulatedDriveMinutes: number | null;
  offsetMs: number;
  frozenNow: number | null;
};

export const DEFAULT_CREATIVE: CreativeSettings = {
  enabled: false,
  mode: "fictional",
  api: "live",
  flightNumber: "FI615",
  airline: "Icelandair",
  origin: "London Heathrow",
  status: "active",
  scheduledMinutes: 75,
  startedAt: 0,
  delayMinutes: 0,
  gate: "D4",
  baggage: "3",
  driveMinutes: null,
  milestone: null,
  driverStep: null,
  simulatedDriveMinutes: null,
  offsetMs: 0,
  frozenNow: null,
};

type CreativeContextValue = {
  settings: CreativeSettings;
  edit: (changes: Partial<CreativeSettings>) => void;
  open: () => void;
  closeAndReset: () => void;
  jumpMinutes: (minutes: number) => void;
  pauseClock: () => void;
  resumeClock: () => void;
};
/** The current time inside Creative Mode, with the time machine applied. */
export function creativeNow(settings: CreativeSettings): number {
  return settings.frozenNow ?? Date.now() + settings.offsetMs;
}

const CreativeContext = createContext<CreativeContextValue | null>(null);

/** Entirely in React memory: refresh, close, or tab close discards overrides. */
export function CreativeProvider({ children }: { children: React.ReactNode }) {
  const [settings, setSettings] = useState<CreativeSettings>(DEFAULT_CREATIVE);
  const value = useMemo<CreativeContextValue>(() => ({
    settings,
    edit: (changes) => setSettings((previous) => ({
      ...previous,
      ...changes,
      // A new arrival time counts from now.
      startedAt: changes.scheduledMinutes === undefined ? previous.startedAt : creativeNow(previous),
    })),
    open: () => setSettings((previous) => previous.enabled ? previous : { ...previous, enabled: true, startedAt: Date.now() }),
    closeAndReset: () => setSettings({ ...DEFAULT_CREATIVE }),
    jumpMinutes: (minutes) => setSettings((previous) => previous.frozenNow === null
      ? { ...previous, offsetMs: previous.offsetMs + minutes * 60_000 }
      : { ...previous, frozenNow: previous.frozenNow + minutes * 60_000 }),
    pauseClock: () => setSettings((previous) => ({ ...previous, frozenNow: Date.now() + previous.offsetMs })),
    resumeClock: () => setSettings((previous) => previous.frozenNow === null ? previous : ({
      ...previous,
      offsetMs: previous.frozenNow - Date.now(),
      frozenNow: null,
    })),
  }), [settings]);
  return <CreativeContext.Provider value={value}>{children}</CreativeContext.Provider>;
}

export function useCreative(): CreativeContextValue {
  const value = useContext(CreativeContext);
  if (!value) throw new Error("CreativeProvider is missing");
  return value;
}

/** Dev-only local representation. Never sent back to the server or other visitors. */
export function creativeFlight(number: string, live: Flight | null, settings: CreativeSettings): Flight {
  const planned = settings.startedAt + settings.scheduledMinutes * 60_000;
  const scheduled = settings.mode === "fictional" || !live
    ? new Date(planned).toISOString()
    : live.arrival.scheduled;
  const estimated = settings.delayMinutes === 0
    ? (settings.mode === "live" ? live?.arrival.estimated ?? null : null)
    : new Date(Date.parse(scheduled) + settings.delayMinutes * 60_000).toISOString();
  const actual = settings.status === "landed" ? new Date(settings.startedAt - 10 * 60_000).toISOString() : null;
  const base: Flight = live ?? {
    number, icaoNumber: null, airline: null, status: "scheduled",
    origin: { iata: null, airport: null },
    arrival: { iata: "KEF", airport: "Keflavík International Airport", terminal: null,
      gate: null, baggage: null, scheduled, estimated: null, actual: null, delayMinutes: null },
  };
  return {
    ...base,
    number: settings.mode === "fictional" ? settings.flightNumber || number : base.number,
    airline: settings.mode === "fictional" ? settings.airline || null : base.airline,
    status: settings.mode === "fictional" ? settings.status : base.status,
    origin: settings.mode === "fictional" ? { iata: null, airport: settings.origin || null } : base.origin,
    arrival: {
      ...base.arrival,
      scheduled,
      estimated: settings.mode === "fictional" || settings.delayMinutes !== 0 ? estimated : base.arrival.estimated,
      actual: settings.mode === "fictional" ? actual : base.arrival.actual,
      delayMinutes: settings.mode === "fictional" || settings.delayMinutes !== 0 ? settings.delayMinutes : base.arrival.delayMinutes,
      gate: settings.mode === "fictional" ? settings.gate || null : base.arrival.gate,
      baggage: settings.mode === "fictional" ? settings.baggage || null : base.arrival.baggage,
    },
  };
}
