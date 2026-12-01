import { type Locator, type Page, expect, test } from "@playwright/test";

/**
 * The whole main flow with the keyboard only (the brief: "The whole main
 * flow works with the keyboard only, with focus always visible").
 * No mouse clicks anywhere in this file: only Tab, Enter, Space and typing.
 */

const TRIP = "id=e2etest001&flight=FI205&type=international&luggage=checked&driver=Alex+Morgan&car=Toyota+Prius&colour=Silver&plate=AB+123&door=4";

/**
 * Presses Tab until `target` has focus, like a keyboard user would.
 * Fails if it takes more than `max` presses (the element can't be reached).
 */
async function tabTo(page: Page, target: Locator, max = 40) {
  for (let i = 0; i < max; i++) {
    await page.keyboard.press("Tab");
    if (await target.evaluate((el) => el === document.activeElement)) return;
  }
  throw new Error("Could not reach the element with Tab.");
}

/** The focused element must show a visible outline (our 2px amber focus ring). */
async function expectVisibleFocus(page: Page) {
  const outline = await page.evaluate(() => {
    const el = document.activeElement as HTMLElement | null;
    if (!el) return null;
    // Radios are hidden on purpose; their styled label shows the ring.
    const target = el.matches("input[type=radio]") ? (el.nextElementSibling as HTMLElement) : el;
    // Text fields show the ring on the box around them.
    const box = el.matches("input:not([type=radio])") ? (el.parentElement as HTMLElement) : target;
    const style = getComputedStyle(box);
    return { style: style.outlineStyle, width: parseFloat(style.outlineWidth) };
  });
  expect(outline?.style).not.toBe("none");
  expect(outline?.width).toBeGreaterThanOrEqual(2);
}

test("set up a pickup with the keyboard only", async ({ page }) => {
  await page.goto("/");

  // The first Tab reaches the skip link.
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Skip to main content" })).toBeFocused();
  await expectVisibleFocus(page);

  // Submitting an empty form shows the error and moves focus to the field.
  await tabTo(page, page.getByLabel("Flight number"));
  await expectVisibleFocus(page);
  await page.keyboard.press("Enter");
  const flightField = page.getByLabel("Flight number");
  await expect(flightField).toBeFocused();
  await expect(flightField).toHaveAttribute("aria-invalid", "true");
  await expect(page.getByText("Enter the flight number.")).toBeVisible();

  // Type a flight, choose Domestic with the arrow keys, and submit with Enter.
  await page.keyboard.type("fi 205");
  await page.keyboard.press("Tab");
  await expect(page.getByRole("radio", { name: "International" })).toBeFocused();
  await expectVisibleFocus(page);
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("radio", { name: "Domestic" })).toBeChecked();

  await tabTo(page, page.getByRole("button", { name: "Start Pickup Timer" }));
  await expectVisibleFocus(page);
  await page.keyboard.press("Enter");

  // A new random trip id comes first, then the trip details.
  await expect(page).toHaveURL(/\/trip\?id=[a-z0-9]{10}&flight=FI205&type=domestic/);
  await expect(page.getByRole("heading", { level: 1, name: "Driver dashboard" })).toBeVisible();
});

test("get the leave time and pick a door with the keyboard only", async ({ page }) => {
  await page.goto(`/trip?${TRIP}`);
  await expect(page.getByText("FI205").first()).toBeVisible();

  await tabTo(page, page.getByRole("button", { name: "Start from Reykjavík" }));
  await expectVisibleFocus(page);
  await page.keyboard.press("Enter");
  await expect(page.getByText(/^(Leave in|Leave now|Running)/)).toBeVisible();

  // The door picker: Tab into the group, then arrow keys move between doors.
  await tabTo(page, page.getByRole("radio", { name: "4" }));
  await page.keyboard.press("ArrowRight");
  await expect(page).toHaveURL(/door=5/);
  await expect(page.getByText("Door 5")).toBeVisible();
});

test("passenger updates their status with the keyboard only", async ({ page }) => {
  await page.goto(`/trip/passenger?${TRIP}`);
  await expect(page.getByText("Where are you now?")).toBeVisible();

  await tabTo(page, page.getByRole("button", { name: /At passport control/ }));
  await expectVisibleFocus(page);
  await page.keyboard.press("Space");

  const button = page.getByRole("button", { name: /At passport control/ });
  await expect(button).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("status").filter({ hasText: "Status updated: Immigration." })).toBeVisible();
});
