import { expect, test } from "@playwright/test";

// Task 18: "Draft with AI" fills an editable update (AI or the rules fallback), suggestions never
// link anything until confirmed, and the Story tab shows an evidence-backed story or the journal
// summary. Evidence validation is unit-tested in src/server/goals/goal-ai.test.ts.
const APP = process.env.E2E_APP_URL;
test.skip(!APP, "E2E_APP_URL not set (needs a running app with a database)");
test.use({ baseURL: APP });
test.setTimeout(300_000);

test("@FR-046 @FR-047 @FR-097 draft an update, suggestions wait for confirmation, goal story", async ({ page }) => {
  const s = Date.now().toString(36);
  const vis = <T extends { filter: (o: { visible: boolean }) => T }>(l: T) => l.filter({ visible: true });
  await page.goto("/register");
  await page.getByLabel("Username", { exact: true }).fill(`ga_${s}`);
  await page.getByLabel("Your name").fill("Ada Journal");
  await page.getByLabel("Password", { exact: true }).fill("a long enough passphrase");
  await page.getByRole("button", { name: "Create account" }).click();
  await page.getByLabel("Workspace name").fill(`Journal ${s}`);
  await page.getByRole("button", { name: "Create workspace" }).click();
  await expect(page).toHaveURL(/\/onboarding$/, { timeout: 60_000 });
  const ws = new URL(page.url()).pathname.replace(/\/onboarding$/, "");

  // Some work to draft from and to suggest.
  await page.goto(`${ws}/today`);
  await vis(page.getByRole("button", { name: "Log work", exact: true })).first().click();
  const dialog = page.getByRole("dialog", { name: "Log work" });
  await dialog.getByLabel("What kind of update?").selectOption("shipped");
  await dialog.getByLabel("Summary").fill("Shipped the onboarding checklist");
  await dialog.getByLabel("Share with").selectOption("workspace").catch(() => undefined);
  await dialog.getByRole("button", { name: "Log it" }).click();
  await expect(dialog).toBeHidden({ timeout: 30_000 });

  await page.goto(`${ws}/goals/new`);
  await vis(page.getByLabel("Goal", { exact: true })).fill("Faster onboarding checklist");
  await vis(page.getByLabel("Who can see it")).selectOption("workspace");
  await vis(page.getByRole("button", { name: "Create goal" })).click();
  await expect(vis(page.getByRole("heading", { name: "Faster onboarding checklist" }))).toBeVisible({ timeout: 60_000 });

  // Suggestions are stored for review; the Linked work count stays 0 until confirmed.
  await vis(page.getByRole("tab", { name: /Linked work/ })).click();
  await vis(page.getByRole("button", { name: "Suggest links" })).click();
  await expect(page.getByText(/suggestion|Nothing in recent work|No recent work/).first()).toBeVisible({ timeout: 90_000 });
  await expect(vis(page.getByRole("tab", { name: "Linked work (0)" }))).toBeVisible();
  const confirm = vis(page.getByRole("button", { name: /^Confirm/ }));
  if (await confirm.count()) {
    await confirm.first().click();
    await expect(vis(page.getByRole("tab", { name: "Linked work (1)" }))).toBeVisible({ timeout: 30_000 });
  }

  // Draft with AI fills the editor; the person publishes it.
  await vis(page.getByRole("button", { name: "Draft with AI" })).click();
  const body = vis(page.getByLabel(/What moved/));
  await expect(body).not.toHaveValue("", { timeout: 90_000 });
  await expect(vis(page.getByRole("status")).filter({ hasText: /draft|linked work|journal/i }).first()).toBeVisible();
  await vis(page.getByRole("button", { name: "Publish update" })).click();
  await expect(page.getByText("Update published")).toBeVisible({ timeout: 60_000 });

  // Story: an AI story with evidence, or the journal summary.
  await vis(page.getByRole("tab", { name: "Story" })).click();
  await vis(page.getByRole("button", { name: /Write the story with AI|Regenerate story/ })).click();
  await expect(vis(page.getByText(/Evidence:|From the journal/)).first()).toBeVisible({ timeout: 90_000 });
});
