import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

// Task 7, one fast journey: log work → What moved → evidence. Ranking and visibility rules are
// unit-tested (src/server/brief/rules.test.ts); this proves the wiring end to end.
const APP = process.env.E2E_APP_URL;
test.skip(!APP, "E2E_APP_URL not set (needs a running app with a database)");
test.use({ baseURL: APP });
test.setTimeout(120_000);

test("@FR-024 @FR-025 @FR-009 @FR-094 @FR-008 @FR-010 @FR-095 log work, see it in What moved, open its evidence", async ({ page }) => {
  const suffix = Date.now().toString(36);
  await page.goto("/register");
  await page.getByLabel("Username", { exact: true }).fill(`brf_${suffix}`);
  await page.getByLabel("Your name").fill("Ada Brief");
  await page.getByLabel("Password", { exact: true }).fill("a long enough passphrase");
  await page.getByRole("button", { name: "Create account" }).click();
  await page.getByLabel("Workspace name").fill(`Brief ${suffix}`);
  await page.getByRole("button", { name: "Create workspace" }).click();
  await expect(page).toHaveURL(/\/onboarding$/, { timeout: 60_000 });
  const ws = new URL(page.url()).pathname.replace(/\/onboarding$/, "");

  await page.goto(`${ws}/today`);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("A quiet start. Nothing needs you yet.");
  await page.getByRole("button", { name: "Log work", exact: true }).first().click();
  const dialog = page.getByRole("dialog", { name: "Log work" });
  await dialog.getByLabel("What kind of update?").selectOption("shipped");
  await dialog.getByLabel("Summary").fill("Shipped the onboarding flow");
  await dialog.getByLabel("Details (optional)").fill("Five steps, skippable, saved on every step.");
  await dialog.getByLabel("Or start a new project").fill("Onboarding");
  await dialog.getByRole("button", { name: "Log it" }).click();
  await expect(dialog).toBeHidden({ timeout: 30_000 });

  const moved = page.locator("[data-slot=card]", { has: page.getByText("What moved", { exact: true }) });
  await expect(moved.getByText("Shipped the onboarding flow")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("1 thing shipped since your last working day.");

  await moved.getByRole("button", { name: 'Why am I seeing "Shipped the onboarding flow"?' }).click();
  const drawer = page.getByRole("dialog", { name: "Why am I seeing this?" });
  await expect(drawer.getByText("You logged this since your last working day.")).toBeVisible();
  await expect(drawer.getByText("Five steps, skippable, saved on every step.")).toBeVisible({ timeout: 30_000 });
  await expect(drawer.getByText("Onboarding", { exact: true })).toBeVisible();
  await page.keyboard.press("Escape");

  // Task 8: the first brief with content is written by AI (once), with evidence on each key point.
  await expect(page.getByText("AI-written")).toBeVisible({ timeout: 60_000 });
  const points = page.getByRole("list", { name: "Key points" });
  await points.getByRole("button", { name: /View evidence for/ }).first().click();
  await expect(page.getByRole("dialog", { name: "Why am I seeing this?" }).getByText("Five steps, skippable, saved on every step.")).toBeVisible({ timeout: 30_000 });
  await page.keyboard.press("Escape");
  // Regenerating with nothing new makes no AI call.
  await page.getByRole("button", { name: "Regenerate" }).click();
  await expect(page.getByText("Nothing new since the last summary, so no AI call was made.")).toBeVisible({ timeout: 30_000 });
  // 60-second mode steps through items and ends with Done for today.
  await page.getByRole("button", { name: "60-second mode" }).click();
  const mode = page.getByRole("dialog", { name: "60-second brief" });
  await expect(mode.getByText("Shipped the onboarding flow", { exact: true })).toBeVisible();
  await page.keyboard.press("j");
  await mode.getByRole("button", { name: "Done for today" }).click();
  await expect(page.getByText("Done for today")).toBeVisible();

  // Reviewed state persists across a reload.
  await moved.getByRole("button", { name: 'More for "Shipped the onboarding flow"' }).click();
  await page.getByRole("menuitem", { name: "Mark reviewed" }).click();
  await expect(moved.getByText("Reviewed")).toBeVisible({ timeout: 30_000 });
  await page.reload();
  await expect(moved.getByText("Reviewed")).toBeVisible();

  // Fade-in animations briefly lower contrast; scan the settled page.
  await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== "running"));
  const r = await new AxeBuilder({ page }).exclude("iframe").withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
  expect(r.violations.map((v) => `${v.id}: ${v.nodes[0]?.html} ${v.nodes[0]?.failureSummary}`)).toEqual([]);
});
