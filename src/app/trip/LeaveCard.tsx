"use client";

import { Button } from "@/components/Button";
import { Card } from "@/components/Card";
import type { DriveState } from "@/lib/hooks";
import { PARKING_MINUTES, type LeavePhase, minutesUntil } from "@/lib/leaveTime";
import { formatClock } from "@/lib/trip";
import styles from "./trip.module.css";

type LeaveCardProps = {
  drive: DriveState;
  /** Set once the drive time has loaded. */
  leave: { at: Date; phase: LeavePhase } | null;
  now: number | null;
  locating: boolean;
  locationError: string;
  onUseMyLocation: () => void;
  onUseDemoLocation: () => void;
  onChangeLocation: () => void;
};

/**
 * "When do I leave home?": the main question the app answers.
 * TODO: this card isn't in the Figma file yet. Add it there so design and code match.
 */
export function LeaveCard(props: LeaveCardProps) {
  const { drive, leave, now } = props;

  // 1. No location yet: ask for one.
  if (drive.kind === "idle") {
    return (
      <Card label="Leave home">
        <p className={styles.muted}>
          Share where you are starting from, and we&apos;ll tell you when to leave, with live traffic and
          weather on the way to Keflavík. Our server and our map service (Mapbox) use your location to plan the
          drive. It is not sent to your passenger or saved with the trip. Later you can choose to share it live.
        </p>
        <div className={styles.actions}>
          <Button onClick={props.onUseMyLocation} disabled={props.locating}>
            {props.locating ? "Finding you…" : "Use my location"}
          </Button>
          <Button variant="secondary" onClick={props.onUseDemoLocation}>
            Start from Reykjavík
          </Button>
        </div>
        {props.locationError ? (
          <p role="alert" className={styles.error}>
            {props.locationError}
          </p>
        ) : null}
      </Card>
    );
  }

  // 2. Waiting for /api/drive.
  if (drive.kind === "loading") {
    return (
      <Card label="Leave home">
        <p role="status" className={styles.message}>
          Checking traffic and weather…
        </p>
      </Card>
    );
  }

  // 3. /api/drive failed (outside Iceland, rate limit, service down).
  if (drive.kind === "error") {
    return (
      <Card label="Leave home">
        <p role="alert" className={styles.error}>
          {drive.message}
        </p>
        <div className={styles.actions}>
          <Button variant="secondary" onClick={props.onChangeLocation}>
            Choose another start
          </Button>
        </div>
      </Card>
    );
  }

  // 4. We know the drive time.
  const { data } = drive;
  const minutes = leave && now !== null ? minutesUntil(now, leave.at) : null;
  const headline =
    !leave || minutes === null
      ? "…"
      : leave.phase === "now"
        ? "Leave now"
        : leave.phase === "late"
          ? `Running ${formatMinutes(-minutes)} late`
          : `Leave in ${formatMinutes(minutes)}`;

  return (
    <Card
      label="Leave home"
      aside={
        <span className={`micro ${styles.live}`}>
          {data.drive.source === "live" ? "Live traffic" : "Estimated traffic"}
        </span>
      }
    >
      <div>
        {/* Not a live region: it changes every minute. The banner announces the phases. */}
        <p className={`${styles.leaveHeadline} ${leave ? styles[`leave_${leave.phase}`] : ""}`}>{headline}</p>
        {leave ? <p className={styles.subtitle}>Leave at {formatClock(leave.at)}</p> : null}
      </div>

      <dl className={styles.facts}>
        <div>
          <dt className="micro">Drive</dt>
          <dd>
            {data.drive.durationMinutes} min · {data.drive.distanceKm} km
          </dd>
        </div>
        <div>
          <dt className="micro">Weather</dt>
          <dd>
            {data.weather === null
              ? "Unavailable"
              : data.weatherDelay.extraPercent > 0
                ? `+${data.adjustedDurationMinutes - data.drive.durationMinutes} min (${data.weatherDelay.extraPercent}%)`
                : "No extra time"}
          </dd>
        </div>
        <div>
          <dt className="micro">Parking</dt>
          <dd>{PARKING_MINUTES} min</dd>
        </div>
        <div>
          <dt className="micro">Total</dt>
          <dd>{data.adjustedDurationMinutes + PARKING_MINUTES} min</dd>
        </div>
      </dl>

      {data.weatherDelay.reasons.length > 0 ? (
        <p className={styles.caption}>
          {data.weather ? `${capitalise(data.weather.description)}, ${Math.round(data.weather.temperatureC)}°C. ` : ""}
          {data.weatherDelay.reasons.join(", ")}.
        </p>
      ) : null}
      {data.warnings.includes("weather_unavailable") ? (
        <p className={styles.caption}>
          We couldn&apos;t check the weather, so no extra time is added for it. Check the road conditions on
          umferdin.is before you go.
        </p>
      ) : null}

      <div>
        <Button variant="ghost" onClick={props.onChangeLocation}>
          Change start location
        </Button>
      </div>
    </Card>
  );
}

/** 23 → "23 min", 95 → "1 h 35 min" */
function formatMinutes(total: number): string {
  if (total < 60) return `${total} min`;
  const hours = Math.floor(total / 60);
  const rest = total % 60;
  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`;
}

function capitalise(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}
