import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

// Task 27: nine cards with comparisons and definitions, drill-down, My insights, a custom metric,
// an experiment marker and a saved view. Counting rules are unit-tested in src/server/insights.
const APP = process.env.E2E_APP_URL;
test.skip(!APP, "E2E_APP_URL not set (needs a running app with a database)");
test.use({ baseURL: APP });
test.setTimeout(300_000);

test("@FR-063 @FR-064 @FR-104 insights: cards, drill-down, my insights, custom metric, marker, saved view", async ({ page }) => {
  const s = Date.now().toString(36);
  const vis = <T extends { filter: (o: { visible: boolean }) => T }>(l: T) => l.filter({ visible: true });
  await page.goto("/register");
  await page.getByLabel("Username", { exact: true }).fill(`in_${s}`);
  await page.getByLabel("Your name").fill("Ada Insight");
  await page.getByLabel("Password", { exact: true }).fill("a long enough passphrase");
  await page.getByRole("button", { name: "Create account" }).click();
  await page.getByLabel("Workspace name").fill(`Insights ${s}`);
  await page.getByRole("button", { name: "Create workspace" }).click();
  await expect(page).toHaveURL(/\/onboarding$/, { timeout: 60_000 });
  const ws = new URL(page.url()).pathname.replace(/\/onboarding$/, "");

  for (const [kind, title] of [["shipped", "Shipped the billing page"], ["blocker", "Waiting on the API key"]] as const) {
    await page.goto(`${ws}/today`);
    await vis(page.getByRole("button", { name: "Log work", exact: true })).first().click();
    const dialog = page.getByRole("dialog", { name: "Log work" });
    await dialog.getByLabel("What kind of update?").selectOption(kind);
    await dialog.getByLabel("Summary").fill(title);
    if (kind === "blocker") await dialog.getByLabel("Details (optional)").fill("Needs the key from ops.");
    await dialog.getByRole("button", { name: "Log it" }).click();
    await expect(dialog).toBeHidden({ timeout: 30_000 });
  }

  await page.goto(`${ws}/insights`);
  for (const h of ["Delivery", "Goals", "Blockers", "Check-in rhythm", "Learning", "Decisions", "Collaboration", "Focus balance", "Agent contributions"]) {
    await expect(vis(page.getByRole("heading", { name: h, exact: true }))).toBeVisible({ timeout: 60_000 });
  }
  const delivery = vis(page.getByRole("article", { name: "Delivery" }));
  await expect(delivery.getByText("1", { exact: true }).first()).toBeVisible();
  await delivery.getByText("How this was counted").click();
  await expect(delivery.getByText(/Work logged as Shipped/)).toBeVisible();
  const axe = await new AxeBuilder({ page }).exclude("iframe").withTags(["wcag2a", "wcag2aa", "wcag22aa"]).analyze();
  expect(axe.violations.map((v) => `${v.id}: ${v.nodes[0]?.target}`)).toEqual([]);

  await vis(page.getByLabel(/My insights/)).check();
  await vis(page.getByRole("button", { name: "Apply" })).click();
  await expect(page).toHaveURL(/mine=1/);
  await expect(vis(page.getByText(/Only your own records/))).toBeVisible();

  await vis(page.getByLabel("Name", { exact: true })).fill("Shipped by hand");
  await vis(page.getByLabel("Category", { exact: true })).selectOption("shipped");
  await vis(page.getByLabel("Source", { exact: true })).selectOption("manual");
  await vis(page.getByRole("button", { name: "Add metric" })).click();
  await expect(page.getByText("Metric added")).toBeVisible({ timeout: 30_000 });
  await expect(vis(page.getByText("Shipped by hand")).first()).toBeVisible();

  await vis(page.getByLabel("What changed")).fill(`Async standups ${s}`);
  await vis(page.getByRole("button", { name: "Add marker" })).click();
  await expect(page.getByText("Marker added")).toBeVisible({ timeout: 30_000 });
  await expect(vis(page.getByText(`Async standups ${s}`)).first()).toBeVisible();
  await expect(vis(page.getByText(/don't show that it caused/))).toBeVisible();

  await vis(page.getByLabel("Save these filters as a view")).fill("Just me this month");
  await vis(page.getByRole("button", { name: "Save view" })).click();
  await expect(page.getByText("View saved")).toBeVisible({ timeout: 30_000 });
  await expect(vis(page.getByRole("link", { name: "Just me this month" }))).toBeVisible();

  await vis(page.getByRole("article", { name: "Delivery" })).getByRole("link", { name: /See the records/ }).click();
  await expect(page).toHaveURL(/\/activity\?.*kind=shipped/, { timeout: 30_000 });
  await expect(vis(page.getByRole("link", { name: "Shipped the billing page" }))).toBeVisible();
});
