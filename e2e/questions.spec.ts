import { expect, test } from "@playwright/test";

// Task 23: create a standing question from a preset, schedule it, answer now (AI or search
// fallback), see it in the Morning Brief, and get "nothing new" on a repeat. Scheduling maths,
// diffs and per-subscriber permissions are unit-tested in src/server/standing/standing.test.ts.
const APP = process.env.E2E_APP_URL;
test.skip(!APP, "E2E_APP_URL not set (needs a running app with a database)");
test.use({ baseURL: APP });
test.setTimeout(300_000);

test("@FR-098 @FR-094 standing question: preset, schedule, answer now, diff, brief", async ({ page }) => {
  const s = Date.now().toString(36);
  const vis = <T extends { filter: (o: { visible: boolean }) => T }>(l: T) => l.filter({ visible: true });
  await page.goto("/register");
  await page.getByLabel("Username", { exact: true }).fill(`sq_${s}`);
  await page.getByLabel("Your name").fill("Ada Standing");
  await page.getByLabel("Password", { exact: true }).fill("a long enough passphrase");
  await page.getByRole("button", { name: "Create account" }).click();
  await page.getByLabel("Workspace name").fill(`Standing ${s}`);
  await page.getByRole("button", { name: "Create workspace" }).click();
  await expect(page).toHaveURL(/\/onboarding$/, { timeout: 60_000 });
  const ws = new URL(page.url()).pathname.replace(/\/onboarding$/, "");

  await page.goto(`${ws}/today`);
  await vis(page.getByRole("button", { name: "Log work", exact: true })).first().click();
  const dialog = page.getByRole("dialog", { name: "Log work" });
  await dialog.getByLabel("What kind of update?").selectOption("decision");
  await dialog.getByLabel("Summary").fill("Decided to ship invoices weekly");
  await dialog.getByRole("button", { name: "Log it" }).click();
  await expect(dialog).toBeHidden({ timeout: 30_000 });

  await page.goto(`${ws}/questions/new`);
  await vis(page.getByRole("button", { name: "Decisions this week" })).click();
  await expect(vis(page.getByLabel("Question"))).toHaveValue(/decisions were made this week/);
  await vis(page.getByRole("button", { name: "Create standing question" })).click();
  await expect(vis(page.getByRole("heading", { name: /decisions were made this week/ }))).toBeVisible({ timeout: 60_000 });
  await expect(vis(page.getByText(/Fri at 15:00/))).toBeVisible();
  await expect(vis(page.getByText(/next /)).first()).toBeVisible();

  await vis(page.getByRole("button", { name: "Answer now" })).click();
  await expect(vis(page.getByText("First answer.")).first()).toBeVisible({ timeout: 90_000 });
  await vis(page.getByRole("button", { name: "Answer now" })).click();
  await expect(vis(page.getByText("Nothing new since the last answer.")).first()).toBeVisible({ timeout: 90_000 });

  await page.goto(`${ws}/today`);
  await expect(vis(page.locator("[data-slot=card]").filter({ hasText: "Standing answers" }).getByRole("link", { name: /decisions were made this week/ }))).toBeVisible({ timeout: 60_000 });
});
