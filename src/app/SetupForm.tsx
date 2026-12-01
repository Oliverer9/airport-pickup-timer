"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { Button } from "@/components/Button";
import { Card } from "@/components/Card";
import { SegmentedControl } from "@/components/SegmentedControl";
import { TextField } from "@/components/TextField";
import { normalizeFlightNumber } from "@/lib/flight/flightNumber";
import { type Luggage, type PassengerType, type Trip, newTripId, tripToQuery } from "@/lib/trip";
import styles from "./page.module.css";

/** Figma "Setup": the driver enters the flight and their car, then starts the timer. */
export function SetupForm({ initial }: { initial: Trip | null }) {
  const router = useRouter();
  const flightRef = useRef<HTMLInputElement>(null);
  const [flight, setFlight] = useState(initial?.flight ?? "");
  const [passengerType, setPassengerType] = useState<PassengerType>(
    initial?.passengerType ?? "international",
  );
  const [luggage, setLuggage] = useState<Luggage>(initial?.luggage ?? "checked");
  const [driver, setDriver] = useState(initial?.driver ?? "");
  const [car, setCar] = useState(initial?.car ?? "");
  const [colour, setColour] = useState(initial?.colour ?? "");
  const [plate, setPlate] = useState(initial?.plate ?? "");
  const [flightError, setFlightError] = useState<string>();

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const number = normalizeFlightNumber(flight);
    if (!number) {
      // Show the error next to the field and move focus there (accessibility skill).
      setFlightError(
        flight.trim()
          ? "That doesn't look like a flight number. Use the airline code and number, like FI 615."
          : "Enter the flight number.",
      );
      flightRef.current?.focus();
      return;
    }
    setFlightError(undefined);
    const trip: Trip = {
      // Keep the id when editing an existing trip, so the passenger's link keeps working.
      id: initial?.id || newTripId(),
      flight: number,
      passengerType,
      luggage,
      driver: driver.trim(),
      car: car.trim(),
      colour: colour.trim(),
      plate: plate.trim().toUpperCase(),
      door: initial?.door ?? "",
    };
    router.push(`/trip?${tripToQuery(trip)}`);
  }

  return (
    <form className={styles.form} onSubmit={handleSubmit} noValidate>
      <Card>
        <div>
          <h2 className={styles.cardTitle}>Flight details</h2>
          <p className={styles.cardLead}>Your timer adapts to the passenger&apos;s arrival journey.</p>
        </div>
        <TextField
          ref={flightRef}
          label="Flight number"
          name="flight"
          value={flight}
          onChange={(event) => setFlight(event.target.value)}
          placeholder="FI 615"
          trailing="Arrival flight"
          hint="Airline code and number. Try FI615, FI205 or FI451."
          error={flightError}
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          mono
          required
        />
        <div className={styles.pair}>
          <SegmentedControl
            legend="Passenger type"
            options={[
              { value: "international", label: "International" },
              { value: "domestic", label: "Domestic" },
            ]}
            value={passengerType}
            onChange={setPassengerType}
          />
          <SegmentedControl
            legend="Luggage"
            options={[
              { value: "carry-on", label: "Carry-on" },
              { value: "checked", label: "Checked" },
            ]}
            value={luggage}
            onChange={setLuggage}
          />
        </div>

        <hr className={styles.divider} />

        <div>
          <h2 className={styles.cardTitle}>Driver &amp; vehicle</h2>
          <p className={styles.cardLead}>Make it easy for your passenger to spot you.</p>
        </div>
        <div className={styles.pair}>
          <TextField
            label="Driver name"
            name="driver"
            value={driver}
            onChange={(event) => setDriver(event.target.value)}
            autoComplete="name"
            maxLength={60}
          />
          <TextField
            label="Car model"
            name="car"
            value={car}
            onChange={(event) => setCar(event.target.value)}
            maxLength={60}
          />
          <TextField
            label="Colour"
            name="colour"
            value={colour}
            onChange={(event) => setColour(event.target.value)}
            maxLength={30}
          />
          <TextField
            label="Licence plate"
            name="plate"
            value={plate}
            onChange={(event) => setPlate(event.target.value)}
            autoCapitalize="characters"
            spellCheck={false}
            maxLength={12}
            mono
          />
        </div>
        <Button type="submit" fullWidth icon="→">
          Start Pickup Timer
        </Button>
      </Card>
    </form>
  );
}
