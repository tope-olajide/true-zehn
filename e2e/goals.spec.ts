import { expect, test } from "@playwright/test";

// Task 17: create an objective, add a measured key result, post an update with Markdown, see the
// objective roll up, and find it on the Morning Brief. Roll-up maths, at-risk rules,
// cadence dates, permissions and the Markdown sanitiser are unit-tested in src/server/goals.
const APP = process.env.E2E_APP_URL;
test.skip(!APP, "E2E_APP_URL not set (needs a running app with a database)");
test.use({ baseURL: APP });
test.setTimeout(300_000);

test("@FR-041 @FR-042 @FR-044 @FR-045 @FR-097 objective with key result, update, roll-up, brief strip", async ({ page }) => {
  const s = Date.now().toString(36);
  await page.goto("/register");
  await page.getByLabel("Username", { exact: true }).fill(`gl_${s}`);
  await page.getByLabel("Your name").fill("Ada Goals");
  await page.getByLabel("Password", { exact: true }).fill("a long enough passphrase");
  await page.getByRole("button", { name: "Create account" }).click();
  await page.getByLabel("Workspace name").fill(`Goals ${s}`);
  await page.getByRole("button", { name: "Create workspace" }).click();
  await expect(page).toHaveURL(/\/onboarding$/, { timeout: 60_000 });
  const ws = new URL(page.url()).pathname.replace(/\/onboarding$/, "");

  // Onboarding step creates the objective.
  await page.goto(`${ws}/onboarding?step=goal`);
  await page.getByLabel("Goal", { exact: true }).fill("Make onboarding effortless");
  await page.getByLabel("Type").selectOption("objective");
  await page.getByLabel("Who can see it").selectOption("workspace");
  await page.getByLabel("How progress is measured").selectOption("rollup");
  await page.getByRole("button", { name: "Add goal and continue" }).click();
  await expect(page).toHaveURL(/onboarding\?step=/, { timeout: 60_000 });

  // Log some work to link later.
  await page.goto(`${ws}/goals`);
  await page.getByRole("link", { name: "Make onboarding effortless" }).click();
  await expect(page.getByRole("heading", { name: "Make onboarding effortless" })).toBeVisible({ timeout: 30_000 });
  const objectiveUrl = page.url();

  await page.getByRole("link", { name: "Add key result" }).click();
  await page.getByLabel("Key result or sub-goal").fill("Cut setup time to 2 days");
  await page.getByLabel("Start", { exact: true }).fill("10");
  await page.getByLabel("Target", { exact: true }).fill("2");
  await page.getByLabel("Unit (optional)").fill("days");
  await page.getByRole("button", { name: "Create goal" }).click();
  await expect(page.getByRole("heading", { name: "Cut setup time to 2 days" })).toBeVisible({ timeout: 60_000 });

  // Update with Markdown: 10 → 6 days is 50%.
  await page.getByLabel(/What moved/).fill("**Shipped** the new invite flow.\n- Next: measure drop-off");
  await page.getByLabel("Current value (days)").fill("6");
  await page.getByLabel("Confidence").selectOption("8");
  await page.getByRole("button", { name: "Publish update" }).click();
  await expect(page.getByText("Update published")).toBeVisible({ timeout: 60_000 });
  await expect(page.locator("li strong", { hasText: "Shipped" })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole("progressbar").first()).toHaveAttribute("aria-label", /50% complete/);

  // The objective rolls up to 50%.
  await page.goto(objectiveUrl);
  await expect(page.getByRole("progressbar").first()).toHaveAttribute("aria-label", /50% complete/, { timeout: 30_000 });
  await expect(page.getByText("The average of its 1 active child goal")).toBeVisible();

  // It appears on the Morning Brief.
  await page.goto(`${ws}/today`);
  const strip = page.locator("[data-slot=card]").filter({ hasText: "Your goals" });
  await expect(strip.getByRole("link", { name: "Make onboarding effortless" })).toBeVisible({ timeout: 60_000 });
});
