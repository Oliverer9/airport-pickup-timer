"use client";

import { BoardingPass } from "@/components/BoardingPass";
import { Button } from "@/components/Button";
import { Card } from "@/components/Card";
import { PickupPointCard } from "@/components/PickupPointCard";
import { Countdown } from "@/components/Countdown";
import { bestArrivalTime } from "@/lib/flight/types";
import { meetingPlace, useFlight, useNow, usePickupPoints, useSharedMilestone } from "@/lib/hooks";
import { currentMilestone } from "@/lib/instructions";
import { type DriverStep, type Milestone, MILESTONE_LABELS, type Trip, formatClock, pickupTime, tripToQuery } from "@/lib/trip";
import { useSimulatedDrive } from "@/lib/liveLocation/simulate";
import { FlightMessage } from "./FlightMessage";
import { PassengerMapCard } from "./PassengerMapCard";
import styles from "./trip.module.css";

/** The milestones the passenger can tap, in order. "In air" isn't one: the flight tells us that. */
const STEPS: { milestone: Milestone; title: string; hint: string }[] = [
  { milestone: "landed", title: "I've landed", hint: "Still on the plane or walking to passport control" },
  { milestone: "immigration", title: "At passport control", hint: "In the queue or showing your passport" },
  { milestone: "baggage", title: "At baggage claim", hint: "Waiting for bags at the belt" },
  { milestone: "curb", title: "Walking out the door", hint: "Ready to meet your driver" },
];

/** What the passenger reads when the driver taps a step. */
const DRIVER_NEWS: Record<DriverStep, string> = {
  home: "",
  "on-the-way": "Your driver is on the way",
  "at-airport": "Your driver is at the airport",
};

/** Figma "Passenger view": opened from the link the driver shares. */
export function PassengerView({ trip }: { trip: Trip }) {
  const { state, retry } = useFlight(trip.flight);
  const now = useNow();
  const { milestone: tapped, driverStep: tappedStep, update: setTapped, shareError } = useSharedMilestone(trip);
  const point = usePickupPoints()?.find(({ id }) => id === trip.point);
  const query = tripToQuery(trip);

  const milestone = state.kind === "ok" ? currentMilestone(state.flight, tapped) : tapped;
  const pickup = state.kind === "ok" ? pickupTime(bestArrivalTime(state.flight), trip) : null;
  const simulated = useSimulatedDrive(pickup); // development only
  const driverStep = simulated.active ? simulated.step : tappedStep;
  const driverNews = DRIVER_NEWS[driverStep];
  const secondsLeft = pickup && now !== null ? Math.max(0, (pickup.getTime() - now) / 1000) : null;

  return (
    <main id="main" className={`${styles.main} ${styles.narrow}`}>
      <h1 className="visually-hidden">Your pickup</h1>
      <p className="micro">Passenger view · {trip.flight}</p>

      {state.kind !== "ok" ? (
        <FlightMessage state={state} flight={trip.flight} onRetry={retry} setupHref={`/?${query}`} />
      ) : (
        <Card label="Time to pickup" aside={<span className={`micro ${styles.live}`}>Live</span>}>
          {secondsLeft === null || !pickup ? (
            <p className={styles.message}>Starting timer…</p>
          ) : (
            <>
              <Countdown size="small" secondsLeft={secondsLeft} totalSeconds={3600} label="Time to pickup" />
              <p className={styles.caption}>Pickup at {formatClock(pickup)} · Same estimate as your driver</p>
            </>
          )}
        </Card>
      )}

      {/* Always on the page, so a screen reader announces it when the text changes. */}
      <p role="status" className="visually-hidden">
        {driverNews}
      </p>
      <BoardingPass
        driver={trip.driver}
        flight={trip.flight}
        status={driverNews || undefined}
        vehicle={trip.car}
        colour={trip.colour}
        terminal="KEF"
        door={meetingPlace(trip, point)}
        plate={trip.plate}
      />

      {simulated.active || (driverStep === "on-the-way" && trip.id) ? (
        <PassengerMapCard tripId={trip.id} now={now} simulated={simulated} />
      ) : null}

      {point ? (
        <Card label="Where to meet">
          <PickupPointCard point={point} />
        </Card>
      ) : null}

      <section className={styles.stack} aria-labelledby="where-heading">
        <div>
          <h2 id="where-heading" className={styles.sectionTitle}>
            Where are you now?
          </h2>
          <p className={styles.muted}>One tap keeps your driver in the loop.</p>
        </div>
        <ul className={styles.stepList}>
          {STEPS.map((step, index) => {
            const isCurrent = milestone === step.milestone;
            return (
              <li key={step.milestone}>
                <button
                  type="button"
                  className={`${styles.stepButton} ${isCurrent ? styles.stepCurrent : ""}`}
                  aria-pressed={isCurrent}
                  onClick={() => setTapped(step.milestone)}
                >
                  <span className={styles.stepNumber} aria-hidden="true">
                    {isCurrent ? "✓" : String(index + 1).padStart(2, "0")}
                  </span>
                  <span className={styles.stepText}>
                    <span className={styles.stepTitle}>{step.title}</span>
                    <span className={styles.stepHint}>{isCurrent ? "Current status" : step.hint}</span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
        <p role="status" className={styles.caption}>
          {tapped ? `Status updated: ${MILESTONE_LABELS[tapped]}.${trip.id ? " Your driver can see it." : ""}` : ""}
        </p>
        {shareError ? (
          <p role="alert" className={styles.error}>
            {shareError}
          </p>
        ) : null}
      </section>

      <Button variant="ghost" href={`/trip?${query}`} icon="↗">
        View driver dashboard
      </Button>
    </main>
  );
}
