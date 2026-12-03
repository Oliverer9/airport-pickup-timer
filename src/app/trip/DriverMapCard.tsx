"use client";

import { useState } from "react";
import { Button } from "@/components/Button";
import { Card } from "@/components/Card";
import { LiveMap } from "@/components/LiveMap";
import { formatDistance, nextStep } from "@/lib/directions/progress";
import { useDirections, useGps, useSendLocation } from "@/lib/liveLocation/hooks";
import type { SimulatedDrive } from "@/lib/liveLocation/simulate";
import { KEF, distanceKm } from "@/lib/places";
import styles from "./trip.module.css";

const GOOGLE_MAPS = `https://www.google.com/maps/dir/?api=1&destination=${KEF.lat},${KEF.lon}&travelmode=driving`;

/** The driver's own map. Sharing it with the passenger is a separate choice, and off at first. */
export function DriverMapCard({ tripId, simulated }: { tripId: string; simulated: SimulatedDrive }) {
  const [opened, setOpened] = useState(false);
  const [sharing, setSharing] = useState(false);
  // Development only: the dev panel can drive the car instead of GPS. That is never sent anywhere.
  const open = opened || simulated.active;
  const gps = useGps(open && !simulated.active);
  const road = useDirections(gps.car);
  const car = simulated.active ? simulated.car : gps.car;
  const directions = simulated.active ? simulated.directions : road.directions;
  const gpsError = gps.error;
  const roadError = simulated.active ? simulated.error : road.error;
  const shareError = useSendLocation(tripId, gps.car, open && sharing && !simulated.active);
  const next = car && directions ? nextStep(directions.line, directions.steps, car) : null;

  return (
    <Card label="Directions to KEF">
      <p className={styles.muted}>
        Set this up while parked. Keep this page open: your position stops when the phone locks or you change app.
      </p>
      {open ? (
        <>
          {car ? (
            <LiveMap label="Map with your car and the road to Keflavík Airport" car={car} line={directions?.line} updateMs={1000} />
          ) : gpsError || roadError ? null : (
            <p role="status" className={styles.message}>
              Finding you…
            </p>
          )}
          {next && car ? (
            <p role="status">
              <strong>{next.text}</strong>
            </p>
          ) : null}
          {next && car ? <p className={styles.caption}>About {formatDistance(distanceKm(car, next))} from here</p> : null}
          {[gpsError, roadError, shareError].filter(Boolean).map((message) => (
            <p key={message} role="alert" className={styles.error}>
              {message}
            </p>
          ))}
          {gpsError && !car ? (
            <Button variant="secondary" onClick={gps.retry}>
              Try again
            </Button>
          ) : null}
          {directions?.source === "mock" ? <p className={styles.caption}>Development: a made-up road.</p> : null}
          {directions && directions.steps.length > 0 ? (
            <details>
              <summary className={styles.summary}>All directions</summary>
              <ol className={styles.directions}>
                {directions.steps.map((step, index) => (
                  <li key={index}>{step.text}</li>
                ))}
              </ol>
            </details>
          ) : null}
          {simulated.active ? <p className={styles.caption}>Simulated drive: nothing is shared.</p> : null}
          {tripId && !simulated.active && (car || sharing) ? (
            <>
              <Button aria-pressed={sharing} variant={sharing ? "secondary" : "primary"} onClick={() => setSharing(!sharing)}>
                Share live location
              </Button>
              <p className={styles.caption}>
                {sharing
                  ? "On. Anyone with the passenger link can see where you are. Tap again to stop."
                  : "Off. If you turn it on, anyone with the passenger link can see where you are. We keep only your newest position, for up to 2 minutes."}
              </p>
            </>
          ) : null}
        </>
      ) : (
        <p className={styles.caption}>
          Your position goes to our server and Mapbox to find the road. The map pictures come from OpenFreeMap.
        </p>
      )}
      <div className={styles.actions}>
        {simulated.active ? null : <Button
          variant={open ? "ghost" : "primary"}
          onClick={() => {
            setOpened(!opened);
            setSharing(false);
          }}
        >
          {open ? "Close map" : "Show map and directions"}
        </Button>}
        <Button variant="secondary" href={GOOGLE_MAPS} target="_blank" icon="↗">
          Google Maps
        </Button>
      </div>
    </Card>
  );
}
