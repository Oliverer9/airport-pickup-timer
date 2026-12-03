import { z } from "zod";

/** Where the driver's car is. Heading is in degrees: 0 is north, 90 is east. */
export const carPosition = z.object({
  lat: z.number().min(-90).max(90),
  lon: z.number().min(-180).max(180),
  heading: z.number().min(0).max(360),
});
export type CarPosition = z.infer<typeof carPosition>;

/** The driver's own secret key. It is never part of the passenger's link. */
export const driverKey = z.string().regex(/^[a-f0-9]{32}$/);

export const shareBody = carPosition.extend({ key: driverKey });
export const stopBody = z.object({ key: driverKey });

export type LiveLocation = CarPosition & { updatedAt: string };

/** What /api/trips/[id]/location returns. */
export type LiveLocationResponse =
  | { ok: true; location: LiveLocation | null }
  | { ok: false; error: "invalid_trip" | "invalid_location" | "not_driver" | "unavailable"; message: string };
