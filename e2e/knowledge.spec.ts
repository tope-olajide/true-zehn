import { expect, test } from "@playwright/test";

// Task 24: a related-knowledge discovery appears on the brief and can be dismissed for good; the
// blocker radar lists open blockers; the expertise map shows only people who opted in; the Start
// here pack builds from shared records. Rules are unit-tested in src/server/knowledge.
const APP = process.env.E2E_APP_URL;
test.skip(!APP, "E2E_APP_URL not set (needs a running app with a database)");
test.use({ baseURL: APP });
test.setTimeout(300_000);

test("@FR-053 @FR-103 discoveries, blocker radar, opt-in expertise, Start here", async ({ page }) => {
  const s = Date.now().toString(36);
  const vis = <T extends { filter: (o: { visible: boolean }) => T }>(l: T) => l.filter({ visible: true });
  await page.goto("/register");
  await page.getByLabel("Username", { exact: true }).fill(`tk_${s}`);
  await page.getByLabel("Your name").fill("Ada Knows");
  await page.getByLabel("Password", { exact: true }).fill("a long enough passphrase");
  await page.getByRole("button", { name: "Create account" }).click();
  await page.getByLabel("Workspace name").fill(`Know ${s}`);
  await page.getByRole("button", { name: "Create workspace" }).click();
  await expect(page).toHaveURL(/\/onboarding$/, { timeout: 60_000 });
  const ws = new URL(page.url()).pathname.replace(/\/onboarding$/, "");

  // A shared decision in Memory, then related work.
  await page.goto(`${ws}/memory/new`);
  await vis(page.getByLabel("Title")).fill("Use Postgres full-text search for invoices");
  await vis(page.getByLabel(/^Decision/)).fill("Postgres tsvector columns for invoice search.");
  await vis(page.getByLabel("Who can see it")).selectOption("workspace");
  await vis(page.getByRole("button", { name: "Save to Memory" })).click();
  await expect(vis(page.getByRole("heading", { name: "Use Postgres full-text search for invoices" }))).toBeVisible({ timeout: 60_000 });

  await page.goto(`${ws}/today`);
  await vis(page.getByRole("button", { name: "Log work", exact: true })).first().click();
  const dialog = page.getByRole("dialog", { name: "Log work" });
  await dialog.getByLabel("What kind of update?").selectOption("blocker");
  await dialog.getByLabel("Summary").fill("Migrating invoice search to Postgres is blocked on credentials");
  await dialog.getByLabel("Details (optional)").fill("Waiting for database credentials.");
  await dialog.getByRole("button", { name: "Log it" }).click();
  await expect(dialog).toBeHidden({ timeout: 30_000 });

  await page.reload();
  const worth = vis(page.locator("[data-slot=card]").filter({ hasText: "Worth knowing" }));
  await expect(worth.getByRole("link", { name: "Use Postgres full-text search for invoices" })).toBeVisible({ timeout: 60_000 });
  await worth.getByRole("button", { name: "Dismiss this suggestion" }).first().click();
  await expect(vis(page.locator("[data-slot=card]").filter({ hasText: "Worth knowing" }))).toHaveCount(0, { timeout: 30_000 });

  await page.goto(`${ws}/knowledge?tab=radar`);
  await expect(vis(page.getByRole("link", { name: /Migrating invoice search/ }))).toBeVisible({ timeout: 30_000 });

  await page.goto(`${ws}/knowledge?tab=experts`);
  await expect(vis(page.getByText("Nobody has joined yet."))).toBeVisible({ timeout: 30_000 });
  await vis(page.getByLabel(/What people can ask you about/)).fill("postgres, invoices");
  await vis(page.getByRole("button", { name: "Join the expertise map" })).click();
  await expect(vis(page.getByText("#postgres"))).toBeVisible({ timeout: 30_000 });

  await page.goto(`${ws}/knowledge`);
  await expect(vis(page.getByRole("link", { name: "Use Postgres full-text search for invoices" }))).toBeVisible({ timeout: 30_000 });
  await vis(page.getByRole("button", { name: /Write the welcome with AI|Refresh the pack/ })).click();
  await expect(vis(page.getByText(/AI-written|lists the records only|isn't available/)).first()).toBeVisible({ timeout: 90_000 });
});
