"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Banner } from "@/components/Banner";
import { Button } from "@/components/Button";
import { Card } from "@/components/Card";
import { Countdown } from "@/components/Countdown";
import { PickupPointCard } from "@/components/PickupPointCard";
import { JourneyStepper } from "@/components/JourneyStepper";
import { StatusBadge } from "@/components/StatusBadge";
import { SegmentedControl } from "@/components/SegmentedControl";
import { TerminalDoors } from "@/components/TerminalDoors";
import { type Flight, type FlightProvider, bestArrivalTime } from "@/lib/flight/types";
import { meetingPlace, useDrive, useFlight, useNow, usePickupPoints, useSharedMilestone } from "@/lib/hooks";
import { type LeaveInfo, currentMilestone, driverInstruction, flightBadge } from "@/lib/instructions";
import { leaveAt, leavePhase } from "@/lib/leaveTime";
import { MILESTONE_LABELS, type Trip, formatClock, pickupTime, tripToQuery, walkOutMinutes } from "@/lib/trip";
import { useSimulatedDrive } from "@/lib/liveLocation/simulate";
import { DriverAlerts } from "./DriverAlerts";
import { DriverMapCard } from "./DriverMapCard";
import { DriverStepCard } from "./DriverStepCard";
import { FlightMessage } from "./FlightMessage";
import { LeaveCard } from "./LeaveCard";
import styles from "./trip.module.css";

/** Figma "Driver dashboard". */
export function DriverDashboard({ trip }: { trip: Trip }) {
  const router = useRouter();
  const { state, retry } = useFlight(trip.flight);
  const [shareMessage, setShareMessage] = useState("");
  const points = usePickupPoints();
  const point = points?.find(({ id }) => id === trip.point);

  const query = tripToQuery(trip);
  const passengerHref = `/trip/passenger?${query}`;
  const setupHref = `/?${query}`;

  /** Keep the place in the URL, so the share link and a page reload both keep it. */
  function changePlace(place: { door: string } | { point: string }) {
    router.replace(`/trip?${tripToQuery({ ...trip, ...place })}`, { scroll: false });
  }

  async function share() {
    const url = `${window.location.origin}${passengerHref}`;
    try {
      if (navigator.share) {
        await navigator.share({ title: `Pickup for ${trip.flight}`, url });
        setShareMessage("Link shared.");
      } else {
        await navigator.clipboard.writeText(url);
        setShareMessage("Link copied. Send it to your passenger.");
      }
    } catch {
      setShareMessage(`Copy this link and send it to your passenger: ${url}`);
    }
  }

  return (
    <main id="main" className={styles.main}>
      <div className={styles.titleRow}>
        <div>
          <h1 className={styles.title}>Driver dashboard</h1>
          <p className={styles.subtitle}>
            {trip.flight}
            {state.kind === "ok" && state.flight.origin.airport
              ? ` · ${state.flight.origin.airport} → Keflavík`
              : " → Keflavík"}
          </p>
        </div>
        <div className={styles.actions}>
          <Button variant="secondary" href={passengerHref} icon="↗">
            Passenger view
          </Button>
          <Button variant="secondary" href={setupHref}>
            Trip details
          </Button>
        </div>
      </div>

      {state.kind === "ok" ? (
        <FlightPanels trip={trip} flight={state.flight} source={state.source} provider={state.provider} place={meetingPlace(trip, point)} />
      ) : (
        <FlightMessage state={state} flight={trip.flight} onRetry={retry} setupHref={setupHref} />
      )}

      <div className={styles.split}>
        {points && points.length > 0 ? (
          <Card label="KEF · Pickup point">
            <SegmentedControl
              legend="Where you meet"
              hideLegend
              options={points.map(({ id, name }) => ({ value: id, label: name }))}
              value={trip.point}
              onChange={(id) => changePlace({ point: id })}
            />
            {point ? <PickupPointCard point={point} /> : null}
          </Card>
        ) : (
          <Card label="KEF · Pickup door">
            <TerminalDoors value={trip.door} onChange={(door) => changePlace({ door })} />
          </Card>
        )}
        <Card label={[trip.car, trip.colour].filter(Boolean).join(" · ") || "Your car"}>
          <div className={styles.carRow}>
            <p className={styles.muted}>{trip.driver || "Add your name in Trip details"}</p>
            {trip.plate ? <p className={styles.plate}>{trip.plate}</p> : null}
          </div>
          <Button onClick={share} fullWidth>
            Share link
          </Button>
          <p role="status" className={styles.caption}>
            {shareMessage}
          </p>
        </Card>
      </div>

      <footer className={styles.footer}>
        <p className="micro">Safety first · Check updates only while parked</p>
        <p className={styles.caption}>Estimate, not a parking limit.</p>
      </footer>
    </main>
  );
}

/** Reykjavík city centre, for demos and for drivers who don't want to share their location. */
const REYKJAVIK = { lat: 64.1466, lon: -21.9426 };

/** Turns a browser geolocation error into something the driver can act on. */
function locationErrorMessage(error: GeolocationPositionError): string {
  if (error.code === error.PERMISSION_DENIED) {
    return "Location is blocked for this site. Allow it in your browser settings, or start from Reykjavík instead.";
  }
  if (error.code === error.TIMEOUT) return "Finding your location took too long. Try again, or start from Reykjavík.";
  return "We couldn't find your location. Try again, or start from Reykjavík.";
}

/** The instruction banner, leave time, countdown, flight card and journey, once the flight has loaded. */
function FlightPanels({
  trip,
  flight,
  source,
  provider,
  place,
}: {
  trip: Trip;
  flight: Flight;
  source: "live" | "mock";
  provider: FlightProvider;
  /** Where to meet, in words. */
  place: string;
}) {
  const now = useNow();
  const { milestone: tapped, driverStep: tappedStep, updateDriver, shareError } = useSharedMilestone(trip);

  // Where the driver starts from. Kept in memory only, never in the URL (that is the passenger's link).
  const [start, setStart] = useState<{ lat: number; lon: number } | null>(null);
  const [locating, setLocating] = useState(false);
  const [locationError, setLocationError] = useState("");
  const drive = useDrive(start);

  function locateMe() {
    if (!("geolocation" in navigator)) {
      setLocationError("This browser can't share your location. Start from Reykjavík instead.");
      return;
    }
    setLocating(true);
    setLocationError("");
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setLocating(false);
        setStart({ lat: position.coords.latitude, lon: position.coords.longitude });
      },
      (error) => {
        setLocating(false);
        setLocationError(locationErrorMessage(error));
      },
      { timeout: 10_000, maximumAge: 5 * 60_000 },
    );
  }

  const arrival = new Date(bestArrivalTime(flight));
  const pickup = pickupTime(arrival.toISOString(), trip);
  const simulated = useSimulatedDrive(pickup); // development only
  const driverStep = simulated.active ? simulated.step : tappedStep;
  const milestone = currentMilestone(flight, tapped);
  const secondsLeft = now === null ? null : Math.max(0, (pickup.getTime() - now) / 1000);

  // Leave time: pickup minus the drive (with weather) minus parking. Recalculated whenever
  // the flight (delays) or the drive (traffic) refreshes.
  let leave: LeaveInfo | undefined;
  if (drive.kind === "ok" && now !== null) {
    const driveMinutes = drive.data.adjustedDurationMinutes;
    const at = leaveAt(pickup, driveMinutes);
    leave = { at, phase: leavePhase(now, at), driveMinutes };
  }
  const instruction = driverInstruction(flight, milestone, arrival, place, leave, driverStep);

  // The ring shows how much of the wait is left since the page was opened.
  const [totalSeconds, setTotalSeconds] = useState<number | null>(null);
  useEffect(() => {
    if (totalSeconds === null && secondsLeft !== null) setTotalSeconds(Math.max(secondsLeft, 60));
  }, [totalSeconds, secondsLeft]);

  return (
    <>
      <Banner tone={instruction.tone}>{instruction.text}</Banner>

      <DriverAlerts
        snapshot={{
          flight: flight.number,
          status: flight.status,
          delayMinutes: flight.arrival.delayMinutes ?? 0,
          leavePhase: driverStep === "home" ? (leave?.phase ?? null) : null, // no "time to leave" once they left
          leaveAt: leave?.at ?? null,
        }}
      />

      {/* A simulated drive changes the step by itself, so there is nothing to tap. */}
      {simulated.active ? null : <DriverStepCard step={driverStep} onChange={updateDriver} error={shareError} />}

      {driverStep === "on-the-way" || simulated.active ? <DriverMapCard tripId={trip.id} simulated={simulated} /> : null}

      {driverStep === "home" ? (
        <LeaveCard
          drive={drive}
          leave={leave ?? null}
          now={now}
          locating={locating}
          locationError={locationError}
          onUseMyLocation={locateMe}
          onUseDemoLocation={() => {
            setLocationError("");
            setStart(REYKJAVIK);
          }}
          onChangeLocation={() => setStart(null)}
        />
      ) : null}

      <div className={styles.split}>
        <Card
          label="Time to pickup"
          aside={<span className={`micro ${styles.live}`}>{source === "live" ? "Live estimate" : "Demo data"}</span>}
        >
          {secondsLeft === null ? (
            <p className={styles.message}>Starting timer…</p>
          ) : (
            <Countdown
              size="large"
              secondsLeft={secondsLeft}
              totalSeconds={totalSeconds ?? secondsLeft}
              label="Estimated pickup in"
            />
          )}
          <p className={styles.caption}>
            Pickup at {formatClock(pickup)}: lands {formatClock(arrival)}, plus {walkOutMinutes(trip)} min to walk out
          </p>
        </Card>

        <Card label="Arriving flight" aside={<StatusBadge status={flightBadge(flight)} />}>
          <div>
            <p className={styles.flightNumber}>{flight.number}</p>
            <p className={styles.muted}>{flight.airline ?? "Unknown airline"}</p>
          </div>
          <dl className={styles.facts}>
            <div>
              <dt className="micro">Passenger</dt>
              <dd>{trip.passengerType === "international" ? "International" : "Domestic"}</dd>
            </div>
            <div>
              <dt className="micro">Luggage</dt>
              <dd>{trip.luggage === "checked" ? "Checked" : "Carry-on"}</dd>
            </div>
            <div>
              <dt className="micro">Lands</dt>
              <dd>{formatClock(arrival)}</dd>
            </div>
            <div>
              <dt className="micro">Baggage belt</dt>
              <dd>{flight.arrival.baggage ?? "Not yet"}</dd>
            </div>
          </dl>
          <div className={styles.milestone}>
            <p className="micro">Current milestone</p>
            <p className={styles.milestoneName}>{MILESTONE_LABELS[milestone]}</p>
          </div>
          {provider === "kef" ? (
            <p className={styles.caption}>Flight times: Keflavík Airport (Isavia)</p>
          ) : null}
        </Card>
      </div>

      <Card label="Passenger journey" aside={<span className="micro">Updated by your passenger</span>}>
        <JourneyStepper current={milestone} />
      </Card>
    </>
  );
}
