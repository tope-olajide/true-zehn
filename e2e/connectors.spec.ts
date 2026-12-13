import { expect, test } from "@playwright/test";

// Task 30: generic connector webhooks refuse unsigned or unexpected requests, and the Integrations
// page shows Jira, Confluence, Asana and Notion with their true status. Live OAuth round trips are
// deferred production checks; handshakes, signatures, refresh and normalization are unit-tested.
const APP = process.env.E2E_APP_URL;
test.skip(!APP, "E2E_APP_URL not set (needs a running app with a database)");
test.use({ baseURL: APP });
test.setTimeout(180_000);

test("@FR-028 @FR-096 @FR-105 connector webhooks reject unsigned requests; cards show status", async ({ page, request }) => {
  const jira = await request.post("/api/webhooks/connect/jira", { headers: { Authorization: "Bearer a.b.c" }, data: { webhookEvent: "jira:issue_updated" } });
  expect([401, 404]).toContain(jira.status());
  const asana = await request.post("/api/webhooks/connect/asana?c=11111111-1111-1111-1111-111111111111&p=1", { headers: { "X-Hook-Secret": "abcdefghijklmnop1234" } });
  expect(asana.status()).toBe(403); // a handshake nobody asked for
  const notion = await request.post("/api/webhooks/connect/notion", { headers: { "X-Notion-Signature": "sha256=00" }, data: { type: "page.created" } });
  expect([401, 404]).toContain(notion.status());
  expect((await request.post("/api/webhooks/connect/nope", { data: {} })).status()).toBe(404);

  const s = Date.now().toString(36);
  await page.goto("/register");
  await page.getByLabel("Username", { exact: true }).fill(`cx_${s}`);
  await page.getByLabel("Your name").fill("Ada Connect");
  await page.getByLabel("Password", { exact: true }).fill("a long enough passphrase");
  await page.getByRole("button", { name: "Create account" }).click();
  await page.getByLabel("Workspace name").fill(`Connect ${s}`);
  await page.getByRole("button", { name: "Create workspace" }).click();
  await expect(page).toHaveURL(/\/onboarding$/, { timeout: 60_000 });
  const ws = new URL(page.url()).pathname.replace(/\/onboarding$/, "");
  await page.goto(`${ws}/integrations`);
  for (const id of ["jira", "confluence", "asana", "notion", "gitlab", "bitbucket", "azure-devops", "trello", "shortcut", "monday", "bugsnag", "zoom", "google-calendar", "outlook-calendar"]) await expect(page.locator(`#${id}`).filter({ visible: true })).toContainText(/Not configured|Not connected|Connected|Needs attention/, { timeout: 30_000 });
  // Calendars are personal; token connectors show a token box (no app needed).
  await expect(page.locator("#google-calendar").filter({ visible: true })).toContainText("Just you");
  await expect(page.locator("#shortcut").filter({ visible: true }).getByLabel("Shortcut API token")).toBeVisible();
  await page.locator("#shortcut").filter({ visible: true }).getByLabel("Shortcut API token").fill("not-a-real-shortcut-token-123");
  await page.locator("#shortcut").filter({ visible: true }).getByRole("button", { name: "Connect" }).click();
  await expect(page.getByText(/didn.t accept that token/)).toBeVisible({ timeout: 30_000 });
});
