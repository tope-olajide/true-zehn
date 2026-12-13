import { expect, test } from "@playwright/test";

// Task 29: the Slack command, Slack interactivity and Linear webhook endpoints refuse unsigned
// requests, and the Integrations page shows Linear's true status. Real Slack and Linear round trips
// are in the deferred production checks (they need the live apps); signatures, modals and
// normalization are unit-tested in src/server/slack.
const APP = process.env.E2E_APP_URL;
test.skip(!APP, "E2E_APP_URL not set (needs a running app with a database)");
test.use({ baseURL: APP });
test.setTimeout(180_000);

test("@FR-028 @FR-029 @FR-105 inbound endpoints reject unsigned requests; Linear shows its status", async ({ page, request }) => {
  const form = { headers: { "Content-Type": "application/x-www-form-urlencoded", "X-Slack-Request-Timestamp": String(Math.floor(Date.now() / 1000)), "X-Slack-Signature": "v0=deadbeef" } };
  for (const path of ["/api/integrations/slack/commands", "/api/integrations/slack/interactive"]) {
    const r = await request.post(path, { ...form, data: "team_id=T123&user_id=U123&text=checkin" });
    expect([401, 404]).toContain(r.status()); // 404 until the Slack app has a signing secret
  }
  const lin = await request.post("/api/webhooks/linear", { headers: { "Content-Type": "application/json", "Linear-Signature": "00", "Linear-Delivery": "234d1a4e-b617-4388-90fe-adc3633d6b72" }, data: { type: "Issue", action: "update", webhookTimestamp: Date.now() } });
  expect([401, 404]).toContain(lin.status());

  const s = Date.now().toString(36);
  await page.goto("/register");
  await page.getByLabel("Username", { exact: true }).fill(`ln_${s}`);
  await page.getByLabel("Your name").fill("Ada Linear");
  await page.getByLabel("Password", { exact: true }).fill("a long enough passphrase");
  await page.getByRole("button", { name: "Create account" }).click();
  await page.getByLabel("Workspace name").fill(`Linear ${s}`);
  await page.getByRole("button", { name: "Create workspace" }).click();
  await expect(page).toHaveURL(/\/onboarding$/, { timeout: 60_000 });
  const ws = new URL(page.url()).pathname.replace(/\/onboarding$/, "");
  await page.goto(`${ws}/integrations`);
  const card = page.getByText(/Completed Linear issues arrive as Progress/).filter({ visible: true }).first();
  await expect(card).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText(/Not configured|Not connected|Connected|Needs attention/).filter({ visible: true }).first()).toBeVisible();
  await expect(page.getByText(/\/truezehn checkin/).filter({ visible: true })).toBeVisible();
});
