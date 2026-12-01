import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

/**
 * Automatic accessibility scan of every page with axe (WCAG 2.1 A and AA).
 * axe finds about half of all accessibility problems: missing names, low
 * contrast, wrong ARIA. The keyboard test covers the rest of the main flow.
 */

const TRIP = "id=e2etest001&flight=FI205&type=international&luggage=checked&driver=Alex+Morgan&car=Toyota+Prius&colour=Silver&plate=AB+123&door=4";

const pages = [
  { name: "Setup", path: "/", ready: "A smoother arrival starts here." },
  { name: "Driver dashboard", path: `/trip?${TRIP}`, ready: "Arriving flight" },
  { name: "Passenger view", path: `/trip/passenger?${TRIP}`, ready: "Where are you now?" },
  { name: "Incomplete link", path: "/trip", ready: "This pickup link is incomplete" },
];

for (const { name, path, ready } of pages) {
  test(`${name} has no axe violations`, async ({ page }) => {
    await page.goto(path);
    await expect(page.getByText(ready).first()).toBeVisible();

    const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();

    // Print what failed, so the CI log says what to fix.
    const summary = results.violations.map((v) => `${v.id}: ${v.help} (${v.nodes.map((n) => n.target.join(" ")).join(", ")})`);
    expect(summary).toEqual([]);
  });
}

test("Setup form errors have no axe violations", async ({ page }) => {
  await page.goto("/");
  await page.getByLabel("Flight number").press("Enter");
  await expect(page.getByText("Enter the flight number.")).toBeVisible();

  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  const summary = results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => `${n.target.join(" ")} ${n.any[0]?.message ?? ""}`).join(" | ")}`);
  expect(summary).toEqual([]);
});
