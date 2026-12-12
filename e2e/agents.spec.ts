import { expect, test, type Page } from "@playwright/test";

// Task 12: an agent teammate posts through a scoped token; scopes and revocation are enforced at
// the API; its check-in sits beside a person's in the team view, labelled Agent.
const APP = process.env.E2E_APP_URL;
test.skip(!APP, "E2E_APP_URL not set (needs a running app with a database)");
test.use({ baseURL: APP });
test.setTimeout(180_000);

async function issueToken(page: Page, scopes: { checkins: boolean; activity: boolean }) {
  const card = page.getByRole("listitem").filter({ hasText: "Release Bot" }).first();
  const checks = card.getByRole("checkbox");
  if (!scopes.checkins) await checks.nth(0).uncheck();
  if (!scopes.activity) await checks.nth(1).uncheck();
  await card.getByRole("button", { name: "Issue token" }).click();
  const box = card.getByRole("textbox", { name: "New token (shown once)" });
  await expect(box).toBeVisible({ timeout: 30_000 });
  return box.inputValue();
}

test("@FR-099 agent tokens are scoped; agent check-ins sit beside people's", async ({ page, request }) => {
  const s = Date.now().toString(36);
  await page.goto("/register");
  await page.getByLabel("Username", { exact: true }).fill(`ada_${s}`);
  await page.getByLabel("Your name").fill("Ada Human");
  await page.getByLabel("Password", { exact: true }).fill("a long enough passphrase");
  await page.getByRole("button", { name: "Create account" }).click();
  await page.getByLabel("Workspace name").fill(`Agents ${s}`);
  await page.getByRole("button", { name: "Create workspace" }).click();
  await expect(page).toHaveURL(/\/onboarding$/, { timeout: 60_000 });
  const ws = new URL(page.url()).pathname.replace(/\/onboarding$/, "");
  await page.goto(`${ws}/people`);
  await page.getByRole("button", { name: "New team" }).first().click();
  await page.getByRole("dialog").getByLabel("Team name").fill("Core");
  await page.getByRole("dialog").getByRole("button", { name: "Create team" }).click();
  await expect(page).toHaveURL(/\/people\/teams\/core$/, { timeout: 30_000 });

  // Create the agent and add it to the team.
  await page.goto(`${ws}/settings/agents`);
  await page.getByLabel("Agent name").fill("Release Bot");
  await page.getByRole("button", { name: "Create agent" }).click();
  await expect(page.getByRole("listitem").filter({ hasText: "Release Bot" }).first()).toBeVisible({ timeout: 30_000 });
  await page.goto(`${ws}/people/teams/core`);
  await page.getByLabel("Add a person").selectOption({ label: "Release Bot" });
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await expect(page.getByRole("link", { name: "Release Bot" }).or(page.getByText("Release Bot", { exact: true })).first()).toBeVisible({ timeout: 30_000 });

  // Two tokens: check-ins only, and full.
  await page.goto(`${ws}/settings/agents`);
  const checkinsOnly = await issueToken(page, { checkins: true, activity: false });
  await page.reload();
  const full = await issueToken(page, { checkins: true, activity: true });
  const auth = (t: string) => ({ Authorization: `Bearer ${t}`, "Content-Type": "application/json" });

  // Scope enforcement and bad tokens.
  expect((await request.post("/api/v1/agent/activities?immediate=true", { headers: auth(checkinsOnly), data: { id: "x1", kind: "shipped", title: "Nope" } })).status()).toBe(403);
  expect((await request.post("/api/v1/agent/checkins?immediate=true", { headers: auth(`tzat_${"x".repeat(43)}`), data: { progress: "x" } })).status()).toBe(401);
  expect((await request.post("/api/v1/agent/checkins?immediate=true", { headers: auth(full), data: { progress: "x", memberId: "someone" } })).status()).toBe(422);

  // The agent checks in and ships; the person checks in.
  const ci = await request.post("/api/v1/agent/checkins?immediate=true", { headers: auth(full), data: { team: "core", progress: "Released v1.2 to staging", plan: "- Watch error rates" } });
  expect(ci.status(), await ci.text()).toBe(201);
  const act = await request.post("/api/v1/agent/activities?immediate=true", { headers: auth(full), data: { id: `release-${s}`, kind: "shipped", title: "Released v1.2", team: "core" } });
  expect(act.status(), await act.text()).toBe(201);
  const again = await request.post("/api/v1/agent/activities?immediate=true", { headers: auth(full), data: { id: `release-${s}`, kind: "shipped", title: "Released v1.2", team: "core" } });
  expect(await again.json()).toMatchObject({ duplicate: true });
  // Buffered mode accepts without touching the database.
  expect((await request.post("/api/v1/agent/activities", { headers: auth(full), data: { id: `buf-${s}`, kind: "progress", title: "Buffered note" } })).status()).toBe(202);

  await page.goto(`${ws}/check-ins`);
  await page.getByLabel("What did you get done?").fill("Reviewed the release notes");
  await page.getByRole("button", { name: "Check in" }).click();
  await expect(page.getByText("Checked in", { exact: true })).toBeVisible({ timeout: 30_000 });

  await page.goto(`${ws}/check-ins/team`);
  await expect(page.getByText("Released v1.2 to staging")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText("Reviewed the release notes")).toBeVisible();
  const botRow = page.getByRole("listitem").filter({ hasText: "Released v1.2 to staging" });
  await expect(botRow.getByText("Agent", { exact: true })).toBeVisible();

  // Revoking stops the token at once.
  await page.goto(`${ws}/settings/agents`);
  await page.getByRole("listitem").filter({ hasText: "Release Bot" }).first().getByRole("button", { name: "Revoke" }).first().click();
  await expect(page.getByText("revoked").first()).toBeVisible({ timeout: 30_000 });
  const revokedStatuses = await Promise.all([checkinsOnly, full].map(async (t) => (await request.post("/api/v1/agent/checkins?immediate=true", { headers: auth(t), data: { progress: "after revoke" } })).status()));
  expect(revokedStatuses).toContain(401);
});
