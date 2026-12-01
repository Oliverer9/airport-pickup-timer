"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/Button";
import { type AlertSnapshot, alertFor } from "@/lib/alerts";
import { type AlertPermission, alertPermission, showAlert, turnOnAlerts } from "@/lib/notify";
import styles from "./trip.module.css";

/**
 * Watches the flight and leave time, and alerts the driver when the flight
 * is delayed or cancelled, or when it's time to leave (rules in lib/alerts.ts).
 * The banner above already announces these on screen; this adds a phone
 * notification and vibration for when the driver isn't looking.
 */
export function DriverAlerts({ snapshot }: { snapshot: AlertSnapshot }) {
  const [permission, setPermission] = useState<AlertPermission>("default");
  const previous = useRef<AlertSnapshot | null>(null);

  // Read the permission in the browser only (it doesn't exist on the server).
  useEffect(() => setPermission(alertPermission()), []);

  const { flight, status, delayMinutes, leavePhase } = snapshot;
  const leaveAtTime = snapshot.leaveAt?.getTime() ?? null;

  useEffect(() => {
    const next: AlertSnapshot = {
      flight,
      status,
      delayMinutes,
      leavePhase,
      leaveAt: leaveAtTime === null ? null : new Date(leaveAtTime),
    };
    const alert = alertFor(previous.current, next);
    previous.current = next;
    if (alert) showAlert(alert, window.location.href);
  }, [flight, status, delayMinutes, leavePhase, leaveAtTime]);

  async function enable() {
    setPermission(await turnOnAlerts());
  }

  if (permission === "unsupported") return null;

  return (
    <div className={styles.alertsRow}>
      {permission === "granted" ? (
        <p className={styles.caption}>
          Alerts are on: we&apos;ll notify you if {flight} is delayed and when it&apos;s time to leave. Keep this page
          open.
        </p>
      ) : permission === "denied" ? (
        <p className={styles.caption}>Alerts are blocked for this site. You can allow them in your browser settings.</p>
      ) : (
        <>
          <p className={styles.caption}>Get a notification if {flight} is delayed or when it&apos;s time to leave.</p>
          <Button variant="secondary" onClick={enable}>
            Turn on alerts
          </Button>
        </>
      )}
    </div>
  );
}
