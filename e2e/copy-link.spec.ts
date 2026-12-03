import { expect, test } from "@playwright/test";

const url = "/trip?id=copylink01&flight=FI615&type=international&luggage=checked";

test("the driver copies the passenger link, and the page still works", async ({ page }) => {
  await page.addInitScript(() => {
    // A phone's share menu that never answers must not matter.
    Object.defineProperty(navigator, "share", { value: () => new Promise(() => {}) });
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText: async (text: string) => document.documentElement.setAttribute("data-copied", text) },
    });
  });
  await page.goto(url);
  await page.getByRole("button", { name: "Copy link" }).click();
  await expect(page.getByText("Link copied.")).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("data-copied", /\/trip\/passenger\?.*id=copylink01/);
  await page.getByRole("link", { name: "Trip details" }).click();
  await expect(page).toHaveURL(/\/\?/);
});

test("the link is shown when the phone won't copy it", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", { value: { writeText: () => Promise.reject(new Error("blocked")) } });
  });
  await page.goto(url);
  await page.getByRole("button", { name: "Copy link" }).click();
  await expect(page.getByText(/Copy this link.*trip\/passenger/)).toBeVisible();
});
