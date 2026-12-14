import { existsSync, readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";

// Task 15: the owner turns on browser push; a person sees the explain-then-ask card, allows
// notifications, subscribes this browser, and sends a test push. Headless browsers can't always
// reach a real push service, so a failed subscribe must show a clear message instead of breaking.
const APP = process.env.E2E_APP_URL;
const env = existsSync(".env.local")
  ? Object.fromEntries(readFileSync(".env.local", "utf8").split(/\r?\n/).filter((l) => l.includes("=")).map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1).trim()]))
  : {};
test.skip(!APP || !env.E2E_PREVIEW_OWNER_PASSWORD, "needs E2E_APP_URL and the preview owner in .env.local");
test.use({ baseURL: APP, permissions: ["notifications"] });
test.setTimeout(180_000);

test("@FR-085 owner turns on push; a device can subscribe and receive a test push", async ({ page }) => {
  await page.goto("/sign-in");
  await page.getByLabel("Username or email").fill(env.E2E_PREVIEW_OWNER);
  await page.getByLabel("Password", { exact: true }).fill(env.E2E_PREVIEW_OWNER_PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL(/\/app$/, { timeout: 60_000 });

  await page.goto("/admin");
  const on = page.getByRole("button", { name: "Turn on browser push" });
  if (await on.isVisible().catch(() => false)) {
    await on.click();
    await expect(page.getByText("Browser push is on")).toBeVisible({ timeout: 30_000 });
  }
  await expect(page.getByText(/Browser push:\s*Configured/)).toBeVisible({ timeout: 30_000 });

  await page.goto("/app");
  const ws = (await page.locator('main a[href^="/w/"]').first().getAttribute("href"))!.replace(/\/$/, "");
  await page.goto(`${ws}/settings/notifications`);
  await expect(page.getByText(/Push sends a notification to this device/)).toBeVisible({ timeout: 30_000 });
  await page.getByRole("button", { name: /Turn on push on this device|Allow notifications on this device/ }).click();
  const devices = page.getByRole("list", { name: "Devices with push" });
  const failed = page.locator("[data-slot=alert]");
  await expect(devices.or(failed)).toBeVisible({ timeout: 60_000 });
  if (await devices.isVisible()) {
    await page.getByRole("button", { name: "Send a test push" }).click();
    await expect(page.getByText(/Sent to \d+ device|Push service answered|turned push off/)).toBeVisible({ timeout: 30_000 });
  } else {
    // Headless Chromium without a push service: the error is shown in plain words.
    await expect(failed).toContainText("couldn't reach its push service");
  }
});
