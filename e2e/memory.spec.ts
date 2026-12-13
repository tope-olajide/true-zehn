import { expect, test } from "@playwright/test";

// Task 21: logging a decision doesn't create a memory; "Save as memory" does, with the work as
// evidence; full-text search finds it; replacing it keeps the history. Templates, permissions,
// supersede rules and grouping are unit-tested in src/server/memory/memory.test.ts.
const APP = process.env.E2E_APP_URL;
test.skip(!APP, "E2E_APP_URL not set (needs a running app with a database)");
test.use({ baseURL: APP });
test.setTimeout(300_000);

test("@FR-048 @FR-052 explicit save as memory, evidence, search, replace", async ({ page }) => {
  const s = Date.now().toString(36);
  const vis = <T extends { filter: (o: { visible: boolean }) => T }>(l: T) => l.filter({ visible: true });
  await page.goto("/register");
  await page.getByLabel("Username", { exact: true }).fill(`mem_${s}`);
  await page.getByLabel("Your name").fill("Ada Memory");
  await page.getByLabel("Password", { exact: true }).fill("a long enough passphrase");
  await page.getByRole("button", { name: "Create account" }).click();
  await page.getByLabel("Workspace name").fill(`Memory ${s}`);
  await page.getByRole("button", { name: "Create workspace" }).click();
  await expect(page).toHaveURL(/\/onboarding$/, { timeout: 60_000 });
  const ws = new URL(page.url()).pathname.replace(/\/onboarding$/, "");

  // Log a decision as work.
  await page.goto(`${ws}/today`);
  await vis(page.getByRole("button", { name: "Log work", exact: true })).first().click();
  const dialog = page.getByRole("dialog", { name: "Log work" });
  await dialog.getByLabel("What kind of update?").selectOption("decision");
  await dialog.getByLabel("Summary").fill("Use Postgres full-text search for Memory");
  await dialog.getByRole("button", { name: "Log it" }).click();
  await expect(dialog).toBeHidden({ timeout: 30_000 });

  // Nothing became memory automatically.
  await page.goto(`${ws}/memory`);
  await expect(vis(page.getByText("No memories yet"))).toBeVisible({ timeout: 30_000 });

  // Save as memory from the work item.
  await page.goto(`${ws}/activity`);
  await vis(page.getByRole("link", { name: "Use Postgres full-text search for Memory" })).first().click();
  await vis(page.getByRole("link", { name: "Save as memory" })).click();
  await expect(vis(page.getByLabel("Title"))).toHaveValue("Use Postgres full-text search for Memory", { timeout: 30_000 });
  await vis(page.getByLabel(/^Rationale/)).fill("Generated tsvector columns with a GIN index keep search inside the database we already run.");
  await vis(page.getByLabel(/^Alternatives considered/)).fill("A hosted search service (another bill).");
  await vis(page.getByRole("button", { name: "Save to Memory" })).click();
  await expect(vis(page.getByRole("heading", { name: "Use Postgres full-text search for Memory" }))).toBeVisible({ timeout: 60_000 });
  const evidence = page.locator("[data-slot=card]").filter({ hasText: "Only records you can see are listed." });
  await expect(vis(evidence.getByRole("link", { name: "Use Postgres full-text search for Memory" }))).toBeVisible();
  const oldUrl = page.url();

  // Full-text search on a word only in the rationale (stemmed: "columns" → "column").
  await page.goto(`${ws}/memory?q=${encodeURIComponent("column index")}`);
  await expect(vis(page.getByRole("link", { name: "Use Postgres full-text search for Memory" }))).toBeVisible({ timeout: 30_000 });
  await expect(vis(page.locator("mark")).first()).toBeVisible();

  // Replace with a new version; the old one is marked replaced and links forward.
  await page.goto(oldUrl);
  await vis(page.getByRole("link", { name: "Replace with a new version" })).click();
  await vis(page.getByLabel("Title")).fill("Use Postgres full-text search, with trigram fallback");
  await vis(page.getByRole("button", { name: "Save and replace the old record" })).click();
  await expect(vis(page.getByRole("heading", { name: "Use Postgres full-text search, with trigram fallback" }))).toBeVisible({ timeout: 60_000 });
  await expect(vis(page.getByText("History, oldest first"))).toBeVisible();
  await page.goto(oldUrl);
  await expect(vis(page.getByText("Replaced by a newer record"))).toBeVisible({ timeout: 30_000 });
});
