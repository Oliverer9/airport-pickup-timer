"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { creativeFlight, useCreative, type ApiSimulation } from "@/lib/creativeMode";
import { REYKJAVIK, driveProgress } from "@/lib/liveLocation/simulate";
import { useNow } from "@/lib/hooks";
import type { DriveResponse } from "@/lib/drive/types";
import { type FlightStatus, bestArrivalTime } from "@/lib/flight/types";
import { type Milestone, formatClock, pickupTime, tripFromParams } from "@/lib/trip";
import styles from "./DevPanel.module.css";

const STATUSES: FlightStatus[] = ["scheduled", "active", "landed", "cancelled", "incident", "diverted", "unknown"];
const MILESTONES: Milestone[] = ["in-air", "landed", "immigration", "baggage", "curb"];
/** The big buttons: one for each step of the passenger's journey. */
const STEPS: { milestone: Milestone; label: string }[] = [
  { milestone: "in-air", label: "In air" },
  { milestone: "landed", label: "Landed" },
  { milestone: "immigration", label: "Passport" },
  { milestone: "baggage", label: "Baggage" },
  { milestone: "curb", label: "At the curb" },
];

/** A ready-made trip, so the panel always has a page to change. */
const DEMO_TRIP = "id=presenta01&flight=FI615&driver=Alex+Morgan&car=Toyota+Prius&colour=Silver&plate=AB+123";

const APIS: ApiSimulation[] = ["live", "loading", "offline", "error"];

/**
 * Creative Mode controls, for trying out delays, cancellations and times.
 * Only in development: layout.tsx leaves it out of the public site.
 * Hide keeps the settings, Reset goes back to live data.
 */
export function DevPanel() {
  const { settings, edit, open, closeAndReset, jumpMinutes, pauseClock, resumeClock } = useCreative();
  const [visible, setVisible] = useState(false);
  const [notification, setNotification] = useState("");
  const pathname = usePathname();
  const closeRef = useRef<HTMLButtonElement>(null);
  const launchRef = useRef<HTMLButtonElement>(null);

  // A made-up drive, so the demo works without a location.
  const driveMinutes = settings.driveMinutes ?? 45;

  const now = useNow(); // redraws every second
  const paused = settings.frozenNow !== null;
  const [starting, setStarting] = useState(false);
  const simulation = simulationNow();

  /** The simulated drive for the trip on this page, worked out the same way as on the page. */
  function simulationNow() {
    const minutes = settings.simulatedDriveMinutes;
    const trip = visible && now !== null ? tripFromParams(new URLSearchParams(window.location.search)) : null;
    if (minutes === null || now === null || !trip) return null;
    const pickup = pickupTime(bestArrivalTime(creativeFlight(trip.flight, null, settings)), trip);
    return { ...driveProgress(pickup, minutes, now), minutesToPickup: (pickup.getTime() - now) / 60_000 };
  }

  /** Uses the real drive time from Reykjavík, or 45 minutes if it can't be found. */
  async function startDrive() {
    setStarting(true);
    let minutes = 45;
    try {
      const response = await fetch(`/api/drive?lat=${REYKJAVIK.lat}&lon=${REYKJAVIK.lon}`);
      const body = (await response.json()) as DriveResponse;
      if (body.ok) minutes = body.adjustedDurationMinutes;
    } catch {
      // Offline: use 45.
    }
    setStarting(false);
    edit({
      mode: "fictional",
      milestone: "in-air",
      status: "active",
      driverStep: null,
      driveMinutes: minutes,
      simulatedDriveMinutes: minutes,
    });
  }

  function driveText() {
    if (!simulation || now === null) return "";
    if (simulation.step === "home") return `Waiting in Reykjavík. Leaves at ${formatClock(new Date(simulation.leavesAt))}`;
    if (simulation.step === "on-the-way") return `Driving. At KEF at ${formatClock(new Date(simulation.arrivesAt))}`;
    return "At KEF";
  }

  function hide() {
    setVisible(false);
    setNotification("");
    requestAnimationFrame(() => launchRef.current?.focus());
  }

  function reset() {
    closeAndReset();
    hide();
  }

  useEffect(() => {
    if (!visible) return;
    closeRef.current?.focus();
    function keyDown(event: KeyboardEvent) {
      if (event.key === "Escape") hide();
    }
    window.addEventListener("keydown", keyDown);
    return () => window.removeEventListener("keydown", keyDown);
  }, [visible]);

  return (
    <>
      <button
        ref={launchRef}
        type="button"
        className={styles.launch}
        hidden={visible}
        onClick={() => { open(); setVisible(true); }}
        aria-expanded={visible}
        aria-controls="creative-controls"
      >
        {settings.enabled ? "DEV · Creative active" : "DEV"}
      </button>
      {visible ? (
        <aside id="creative-controls" className={styles.panel} aria-label="Developer creative controls">
          <div className={styles.top}>
            <div><p className="micro">Local-only sandbox</p><h2>Creative Mode</h2></div>
            <div className={styles.actions}>
              <button ref={closeRef} type="button" onClick={hide}>Hide</button>
              <button type="button" onClick={reset}>Reset</button>
            </div>
          </div>
          <p className={styles.notice} role="status">Overrides apply only in this browser tab. Refresh the page or press Reset to go back to live data. Nothing is sent to other users.</p>
          {pathname.startsWith("/trip") ? null : (
            <p className={styles.notice}>This page doesn&apos;t change. Open the driver or passenger page below.</p>
          )}
          <div className={styles.links}>
            <Link href={`/trip?${DEMO_TRIP}`}>Driver page</Link>
            <Link href={`/trip/passenger?${DEMO_TRIP}`}>Passenger page</Link>
          </div>
          <h3>Passenger</h3>
          <div className={styles.actions}>
            {STEPS.map(({ milestone, label }) => (
              <button
                key={milestone}
                type="button"
                aria-pressed={settings.milestone === milestone}
                onClick={() =>
                  milestone === "in-air"
                    ? edit({ mode: "fictional", milestone, status: "active", delayMinutes: 0, driveMinutes })
                    : // After landing the driver is already at the airport, so there is no drive left.
                      edit({ mode: "fictional", milestone, status: "landed", driveMinutes: null })
                }
              >
                {label}
              </button>
            ))}
          </div>
          <div className={styles.top}>
            <h3>Simulated drive</h3>
          </div>
          {settings.simulatedDriveMinutes !== null ? (
            <>
              <p className={styles.help}>
                {driveText()} · The drive takes {settings.simulatedDriveMinutes} min
              </p>
              <div className={styles.actions}>
                <button
                  type="button"
                  disabled={!simulation}
                  onClick={() => simulation && now !== null && jumpMinutes((simulation.leavesAt - now) / 60_000 - 0.1)}
                >
                  Go to leave time
                </button>
                <button type="button" onClick={() => jumpMinutes(-5)}>+5 min left (back)</button>
                <button type="button" onClick={() => jumpMinutes(5)}>−5 min left (forward)</button>
                <button type="button" onClick={paused ? resumeClock : pauseClock}>{paused ? "Play" : "Pause time"}</button>
                <button type="button" onClick={() => edit({ simulatedDriveMinutes: null, driverStep: null })}>End drive</button>
              </div>
              {simulation && simulation.minutesToPickup > 0 ? (
                <div className={styles.fields}>
                  <label>Time to pickup (minutes)
                    <input
                      type="range"
                      min="0"
                      max="180"
                      step="0.1"
                      value={simulation.minutesToPickup}
                      aria-valuetext={`${Math.ceil(simulation.minutesToPickup)} minutes to pickup`}
                      onChange={(e) => jumpMinutes(simulation.minutesToPickup - Number(e.target.value))}
                    />
                  </label>
                </div>
              ) : null}
            </>
          ) : (
            <div className={styles.actions}>
              <button type="button" disabled={starting} onClick={startDrive}>
                {starting ? "Finding the drive time…" : "Simulate drive from Reykjavík"}
              </button>
            </div>
          )}
          <p className={styles.help}>The car follows the countdown. It leaves at the leave time, and has 5 minutes to park.</p>
          <div className={styles.top}><h3>Time machine</h3><span className="micro">{settings.frozenNow === null ? "Running" : "Paused"}</span></div>
          <div className={styles.actions}>
            <button type="button" onClick={() => jumpMinutes(-15)}>−15 min</button>
            <button type="button" onClick={() => jumpMinutes(15)}>+15 min</button>
            <button type="button" onClick={() => jumpMinutes(60)}>+1 hour</button>
            <button type="button" onClick={settings.frozenNow === null ? pauseClock : resumeClock}>{settings.frozenNow === null ? "Pause" : "Resume"}</button>
          </div>
          <div className={styles.actions}>
            <button type="button" onClick={() => edit({ mode: "fictional", milestone: "in-air", status: "cancelled", delayMinutes: 0 })}>Cancelled</button>
            <button type="button" onClick={() => edit({ mode: "fictional", milestone: "in-air", status: "active", delayMinutes: 45, driveMinutes })}>Delayed 45 min</button>
            <button type="button" onClick={() => setNotification("Developer test alert triggered locally — no push notification was sent.")}>Test alert</button>
          </div>
          {notification ? <p role="status" className={styles.notice}>{notification}</p> : null}
          <details className={styles.more}>
            <summary>More settings</summary>
            <div className={styles.fields}>
              <label>Flight source
                <select value={settings.mode} onChange={(e) => edit({ mode: e.target.value as "live" | "fictional" })}>
                  <option value="fictional">Fictional / manual flight</option>
                  <option value="live">Real KEF flight</option>
                </select>
              </label>
              <label>Flight number
                <input value={settings.flightNumber} maxLength={12} onChange={(e) => edit({ flightNumber: e.target.value.toUpperCase() })} />
              </label>
              <p className={styles.help}>To view a real flight, enter its number on the main Setup screen. The flight number here controls the fictional preview.</p>
              {settings.mode === "fictional" ? <>
                <label>Airline <input value={settings.airline} onChange={(e) => edit({ airline: e.target.value })}/></label>
                <label>Origin <input value={settings.origin} onChange={(e) => edit({ origin: e.target.value })}/></label>
                <label>Flight status
                  <select value={settings.status} onChange={(e) => edit({ status: e.target.value as FlightStatus })}>
                    {STATUSES.map((status) => <option key={status} value={status}>{status}</option>)}
                  </select>
                </label>
                <label>Scheduled arrival in minutes
                  <input type="number" min="-1440" max="1440" value={settings.scheduledMinutes} onChange={(e) => edit({ scheduledMinutes: Number(e.target.value) || 0 })}/>
                </label>
                <label>Gate <input value={settings.gate} onChange={(e) => edit({ gate: e.target.value })}/></label>
                <label>Baggage belt <input value={settings.baggage} onChange={(e) => edit({ baggage: e.target.value })}/></label>
              </> : null}
              <label>Extra delay (minutes)
                <input type="number" min="0" max="1440" value={settings.delayMinutes} onChange={(e) => edit({ delayMinutes: Math.max(0, Number(e.target.value) || 0) })}/>
              </label>
              <label>Travel time (minutes; empty = real traffic)
                <input type="number" min="0" max="1440" value={settings.driveMinutes ?? ""} onChange={(e) => edit({ driveMinutes: e.target.value === "" ? null : Math.max(0, Number(e.target.value)) })}/>
              </label>
              <label>Passenger milestone
                <select value={settings.milestone ?? ""} onChange={(e) => edit({ milestone: e.target.value ? e.target.value as Milestone : null })}>
                  <option value="">Use passenger updates</option>
                  {MILESTONES.map((step) => <option key={step} value={step}>{step}</option>)}
                </select>
              </label>
              <label>Simulate API state
                <select value={settings.api} onChange={(e) => edit({ api: e.target.value as ApiSimulation })}>
                  {APIS.map((kind) => <option key={kind} value={kind}>{kind === "live" ? "Normal response" : kind}</option>)}
                </select>
              </label>
            </div>
          </details>
        </aside>
      ) : null}
    </>
  );
}
