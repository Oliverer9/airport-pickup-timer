"use client";

import { Card } from "@/components/Card";
import { LiveMap } from "@/components/LiveMap";
import { formatDistance, roadLeftKm } from "@/lib/directions/progress";
import { POLL_MS, useDirections, useDriverLocation } from "@/lib/liveLocation/hooks";
import type { SimulatedDrive } from "@/lib/liveLocation/simulate";
import { KEF, distanceKm } from "@/lib/places";
import styles from "./trip.module.css";

/** Where the driver is, if they chose to share it. */
export function PassengerMapCard({ tripId, now, simulated }: { tripId: string; now: number | null; simulated: SimulatedDrive }) {
  // Development only: the dev panel can drive the car instead of a real driver.
  const live = useDriverLocation(tripId, !simulated.active);
  const road = useDirections(live.location);
  const location =
    simulated.active && simulated.car && now !== null
      ? { ...simulated.car, updatedAt: new Date(now).toISOString() }
      : simulated.active ? null : live.location;
  const directions = simulated.active ? simulated.directions : road.directions;
  const roadError = simulated.active ? simulated.error : road.error;
  const error = simulated.active ? "" : live.error;
  const seconds = location && now !== null ? Math.max(0, Math.round((now - Date.parse(location.updatedAt)) / 1000)) : 0;
  const old = location !== null && seconds > 30;

  return (
    <Card
      label="Where your driver is"
      aside={location && !old ? <span className={`micro ${styles.live}`}>{simulated.active ? "Simulated" : "Live"}</span> : null}
    >
      {location ? (
        <>
          <LiveMap label="Map with your driver's car" car={location} line={directions?.line} updateMs={simulated.active ? 1000 : POLL_MS} />
          <p>
            {directions ? (
              <>
                <strong>{formatDistance(roadLeftKm(directions.line, location))}</strong> left by road
              </>
            ) : (
              <>
                <strong>{formatDistance(distanceKm(location, KEF))}</strong> from the airport, in a straight line
              </>
            )}
          </p>
          {directions?.source === "mock" ? <p className={styles.caption}>Development: a made-up road.</p> : null}
          {roadError ? <p className={styles.caption}>The road can&apos;t be shown right now.</p> : null}
          <p className={styles.caption}>{old ? `Last seen ${seconds} seconds ago` : "Updated a moment ago"}</p>
        </>
      ) : (
        <p role="status" className={styles.muted}>
          {simulated.active ? "Loading the simulated drive…" : "Your driver isn't sharing their location right now."}
        </p>
      )}
      {error ? (
        <p role="alert" className={styles.error}>
          {error}
        </p>
      ) : null}
    </Card>
  );
}
