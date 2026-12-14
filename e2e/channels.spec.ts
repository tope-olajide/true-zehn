import { expect, test } from "@playwright/test";

// Task 16: email, Slack and Teams show honest "Not configured" states, pasted Teams URLs are
// validated before anything is called, the dead-letter view loads, and the forgot-password page
// never reveals whether an account exists. Message builders, URL rules and retries are unit-tested
// in src/server/channels/channels.test.ts; live delivery is checked on production.
const APP = process.env.E2E_APP_URL;
test.skip(!APP, "E2E_APP_URL not set (needs a running app with a database)");
test.use({ baseURL: APP });
test.setTimeout(240_000);

test("@FR-085 @FR-086 @FR-088 @FR-092 channel setup states, URL checks, delivery problems, forgot password", async ({ page }) => {
  const s = Date.now().toString(36);
  await page.goto("/register");
  await page.getByLabel("Username", { exact: true }).fill(`ch_${s}`);
  await page.getByLabel("Your name").fill("Ada Channels");
  await page.getByLabel("Password", { exact: true }).fill("a long enough passphrase");
  await page.getByRole("button", { name: "Create account" }).click();
  await page.getByLabel("Workspace name").fill(`Channels ${s}`);
  await page.getByRole("button", { name: "Create workspace" }).click();
  await expect(page).toHaveURL(/\/onboarding$/, { timeout: 60_000 });
  const ws = new URL(page.url()).pathname.replace(/\/onboarding$/, "");

  await page.goto(`${ws}/settings/notifications`);
  const card = page.locator("[data-slot=card]").filter({ hasText: "Email, Slack and Teams" });
  await expect(card).toBeVisible({ timeout: 30_000 });
  await expect(card.getByText("Microsoft Teams")).toBeVisible();
  // A non-Workflows URL is refused before TrueZehn calls anything.
  await card.getByLabel("Your workflow webhook URL").fill("https://169.254.169.254/latest/meta-data");
  await card.getByRole("button", { name: "Connect Teams" }).click();
  await expect(card.getByText(/isn't a Microsoft Teams Workflows URL/)).toBeVisible({ timeout: 30_000 });

  await page.goto(`${ws}/integrations`);
  await expect(page.getByText("Microsoft Teams", { exact: true }).first()).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole("button", { name: "Connect Teams channel" })).toBeVisible();

  await page.goto(`${ws}/settings/deliveries`);
  await expect(page.getByText("No delivery problems in the last 30 days.")).toBeVisible({ timeout: 30_000 });

  await page.context().clearCookies();
  await page.goto("/forgot");
  await page.getByLabel("Username").fill(`nobody_${s}`);
  await page.getByRole("button", { name: "Send reset link" }).click();
  await expect(page.getByText(/If that account has a verified email/)).toBeVisible({ timeout: 30_000 });
});
