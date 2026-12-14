import { expect, test } from "@playwright/test";

// Task 22: search finds work across modules; Ask Zehn answers with sources the asker can see (AI
// or the search fallback), says so when nothing matches, saves answers, and keeps history.
// Planning, citation checks and coverage are unit-tested in src/server/ask/ask.test.ts.
const APP = process.env.E2E_APP_URL;
test.skip(!APP, "E2E_APP_URL not set (needs a running app with a database)");
test.use({ baseURL: APP });
test.setTimeout(300_000);

test("@FR-049 @FR-050 @FR-051 @FR-052 @FR-054 search and Ask Zehn with sources", async ({ page, request }) => {
  const s = Date.now().toString(36);
  const vis = <T extends { filter: (o: { visible: boolean }) => T }>(l: T) => l.filter({ visible: true });
  expect((await request.post("/api/ask", { data: { workspace: "x", question: "hello there" } })).status()).toBe(401);

  await page.goto("/register");
  await page.getByLabel("Username", { exact: true }).fill(`ask_${s}`);
  await page.getByLabel("Your name").fill("Ada Asker");
  await page.getByLabel("Password", { exact: true }).fill("a long enough passphrase");
  await page.getByRole("button", { name: "Create account" }).click();
  await page.getByLabel("Workspace name").fill(`Ask ${s}`);
  await page.getByRole("button", { name: "Create workspace" }).click();
  await expect(page).toHaveURL(/\/onboarding$/, { timeout: 60_000 });
  const ws = new URL(page.url()).pathname.replace(/\/onboarding$/, "");

  await page.goto(`${ws}/today`);
  await vis(page.getByRole("button", { name: "Log work", exact: true })).first().click();
  const dialog = page.getByRole("dialog", { name: "Log work" });
  await dialog.getByLabel("What kind of update?").selectOption("decision");
  await dialog.getByLabel("Summary").fill("Chose Postgres for invoice search");
  await dialog.getByLabel("Details (optional)").fill("Generated tsvector columns keep invoice search inside Netlify Database.");
  await dialog.getByRole("button", { name: "Log it" }).click();
  await expect(dialog).toBeHidden({ timeout: 30_000 });

  // Search (stemmed: "invoices" finds "invoice").
  await page.goto(`${ws}/search?q=invoices`);
  await expect(vis(page.getByRole("link", { name: "Chose Postgres for invoice search" }))).toBeVisible({ timeout: 30_000 });

  // Ask: sources appear and the answer is cited (AI) or lists matches (fallback).
  await page.goto(`${ws}/ask`);
  await vis(page.getByLabel("Ask Zehn")).fill("Why did we choose Postgres for invoice search?");
  await vis(page.getByRole("button", { name: "Ask", exact: true })).click();
  const sources = vis(page.getByRole("list", { name: "Sources" })).first();
  await expect(sources.getByRole("link", { name: "Chose Postgres for invoice search" })).toBeVisible({ timeout: 90_000 });
  await expect(vis(page.getByText(/Searched only records you can see/)).first()).toBeVisible();
  await expect(page).toHaveURL(/\/ask\/[0-9a-f-]{36}$/, { timeout: 30_000 });
  await vis(page.getByRole("button", { name: "Save answer" })).first().click();
  await expect(page.getByText("Saved to your answers")).toBeVisible({ timeout: 30_000 });
  const conversation = page.url();
  // Save as memory (only offered for verified AI answers): the answer arrives in the Memory form to review.
  const toMemory = vis(page.getByRole("link", { name: "Save as memory" })).first();
  if (await toMemory.count()) {
    await toMemory.click();
    await expect(vis(page.getByLabel("Title"))).toHaveValue(/Why did we choose Postgres/, { timeout: 30_000 });
    await expect(vis(page.getByLabel(/^Details/))).not.toHaveValue("");
    await page.goto(conversation);
  }

  // Nothing matches → an honest "not enough evidence" answer, no invented content.
  await vis(page.getByLabel("Ask Zehn")).fill("What is our quarterly marketing budget for zeppelins?");
  await vis(page.getByRole("button", { name: "Ask", exact: true })).click();
  await expect(vis(page.getByText(/couldn't find anything|Not enough evidence/)).first()).toBeVisible({ timeout: 90_000 });

  // History and saved answers survive a reload.
  await page.reload();
  await expect(vis(page.getByRole("region", { name: "Saved answers" }).or(page.locator("[data-slot=card]").filter({ hasText: "Saved answers" }))).first().getByRole("link", { name: /Why did we choose Postgres/ })).toBeVisible({ timeout: 30_000 });
});
