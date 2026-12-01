/**
 * Shows driver alerts as system notifications. Browser code only.
 *
 * Limits (say these honestly at the presentation):
 * - The driver must tap "Turn on alerts" first: browsers only ask for
 *   permission after a tap.
 * - The page has to stay open (it can be in the background). Alerts while
 *   the page is closed would need server push (Web Push), which we don't have.
 * - iPhones only allow notifications for web apps added to the Home Screen.
 */

import type { DriverAlert } from "@/lib/alerts";

export type AlertPermission = "unsupported" | "default" | "granted" | "denied";

export function alertPermission(): AlertPermission {
  if (typeof window === "undefined" || !("Notification" in window)) return "unsupported";
  return Notification.permission;
}

async function registration(): Promise<ServiceWorkerRegistration | null> {
  if (!("serviceWorker" in navigator)) return null;
  try {
    await navigator.serviceWorker.register("/sw.js");
    return await navigator.serviceWorker.ready;
  } catch {
    return null;
  }
}

/** Asks for permission. Call it only from a click. */
export async function turnOnAlerts(): Promise<AlertPermission> {
  if (alertPermission() === "unsupported") return "unsupported";
  const result = await Notification.requestPermission();
  if (result === "granted") await registration();
  return result;
}

export async function showAlert(alert: DriverAlert, url: string): Promise<void> {
  if ("vibrate" in navigator) navigator.vibrate([200, 100, 200]);
  if (alertPermission() !== "granted") return;

  const options: NotificationOptions = { body: alert.body, tag: "pickup-alert", data: { url } };
  const sw = await registration();
  if (sw) {
    await sw.showNotification(alert.title, options);
  } else {
    new Notification(alert.title, options);
  }
}
