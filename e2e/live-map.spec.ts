import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

/** The driver shares their place, the passenger sees it, and it goes away when the driver stops. */
test("the driver can share and stop sharing their live location", async ({ browser }) => {
  const id = `map${String(Date.now()).slice(-7)}`;
  const trip = `id=${id}&flight=FI615&type=international&luggage=checked`;
  const driverPhone = await browser.newContext({
    permissions: ["geolocation"],
    geolocation: { latitude: 64.1466, longitude: -21.9426 },
  });
  const passengerPhone = await browser.newContext();
  const driver = await driverPhone.newPage();
  const passenger = await passengerPhone.newPage();

  await driver.goto(`/trip?${trip}`);
  await driver.getByRole("button", { name: "I'm on my way" }).click();
  await driver.getByRole("button", { name: "Show map and directions" }).click();
  await expect(driver.getByText("Turn right onto Reykjanesbraut.").first()).toBeVisible();

  // Opening the map shares nothing.
  await passenger.goto(`/trip/passenger?${trip}`);
  await expect(passenger.getByText("Your driver isn't sharing their location right now.")).toBeVisible({ timeout: 20_000 });

  const share = driver.getByRole("button", { name: "Share live location" });
  await expect(share).toHaveAttribute("aria-pressed", "false");
  await share.click();
  await expect(passenger.getByText("left by road")).toBeVisible({ timeout: 20_000 });

  // Zooming must last: the next position update may not move the map back.
  const follow = passenger.getByRole("button", { name: "Follow car" });
  await passenger.getByRole("button", { name: "Zoom out" }).click({ timeout: 20_000 });
  await expect(follow).toHaveAttribute("aria-pressed", "false");
  await passenger.waitForTimeout(6000);
  await expect(follow).toHaveAttribute("aria-pressed", "false");
  await follow.click();
  await expect(follow).toHaveAttribute("aria-pressed", "true");

  for (const page of [driver, passenger]) {
    const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
    expect(results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
  }

  // Another phone with the link can't pretend to be the driver.
  const fake = await passenger.request.put(`/api/trips/${id}/location`, {
    data: { key: "b".repeat(32), lat: 65, lon: -18, heading: 0 },
  });
  expect(fake.status()).toBe(403);

  await share.click();
  await expect(passenger.getByText("Your driver isn't sharing their location right now.")).toBeVisible({ timeout: 20_000 });

  await driverPhone.close();
  await passengerPhone.close();
});
