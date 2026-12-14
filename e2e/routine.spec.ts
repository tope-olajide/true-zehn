import { expect, test } from "@playwright/test";

// Task 14: the morning routine saves and persists, a test brief reaches the bell, and the internal
// run endpoint rejects unsigned calls. Schedule maths (DST, Lagos, slots, stale versions) is
// unit-tested in src/server/schedules/rules.test.ts.
const APP = process.env.E2E_APP_URL;
test.skip(!APP, "E2E_APP_URL not set (needs a running app with a database)");
test.use({ baseURL: APP });
test.setTimeout(240_000);

test("@FR-081 @FR-087 @FR-013 routine saves; test brief notifies; internal runs need a signature", async ({ page, request }) => {
  const unsigned = await request.post("/api/internal/schedules/run", { data: { event: "truezehn.schedule.tick", scheduleId: "x", version: 1, dueAt: Date.now() } });
  expect(unsigned.status()).toBe(404);

  const s = Date.now().toString(36);
  await page.goto("/register");
  await page.getByLabel("Username", { exact: true }).fill(`rt_${s}`);
  await page.getByLabel("Your name").fill("Ada Routine");
  await page.getByLabel("Password", { exact: true }).fill("a long enough passphrase");
  await page.getByRole("button", { name: "Create account" }).click();
  await page.getByLabel("Workspace name").fill(`Routine ${s}`);
  await page.getByRole("button", { name: "Create workspace" }).click();
  await expect(page).toHaveURL(/\/onboarding$/, { timeout: 60_000 });
  const ws = new URL(page.url()).pathname.replace(/\/onboarding$/, "");

  await page.goto(`${ws}/settings/routine`);
  await page.getByLabel("Brief time").selectOption("07:45");
  await page.getByRole("group", { name: "Brief days" }).getByLabel("Sat").check();
  await page.getByRole("button", { name: "Save routine" }).click();
  await expect(page.getByText("Morning routine saved")).toBeVisible({ timeout: 30_000 });
  await page.reload();
  await expect(page.getByLabel("Brief time")).toHaveValue("07:45", { timeout: 30_000 });
  await expect(page.getByText(/Next: /)).toBeVisible();

  await page.getByRole("button", { name: "Send me a test brief now" }).click();
  await expect(page.getByText(/Test brief/).first()).toBeVisible({ timeout: 60_000 });
  await page.goto(`${ws}/notifications`);
  await expect(page.getByRole("link", { name: "Test: your Morning Brief is ready" })).toBeVisible({ timeout: 30_000 });
});
