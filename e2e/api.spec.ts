import { expect, test } from "@playwright/test";

// Task 32: API key scopes, idempotent writes, revocation, a webhook with its signing secret, and a
// custom source with mapping and dedupe. Signatures and mapping rules are unit-tested in src/server/api.
const APP = process.env.E2E_APP_URL;
test.skip(!APP, "E2E_APP_URL not set (needs a running app with a database)");
test.use({ baseURL: APP });
test.setTimeout(240_000);
const vis = <T extends { filter: (o: { visible: boolean }) => T }>(l: T) => l.filter({ visible: true });

test("@FR-031 @FR-055 @FR-068 API keys, idempotency, webhooks and custom sources", async ({ page, request }) => {
  const s = Date.now().toString(36);
  await page.goto("/register");
  await page.getByLabel("Username", { exact: true }).fill(`api_${s}`);
  await page.getByLabel("Your name").fill("Ada Api");
  await page.getByLabel("Password", { exact: true }).fill("a long enough passphrase");
  await page.getByRole("button", { name: "Create account" }).click();
  await page.getByLabel("Workspace name").fill(`Api ${s}`);
  await page.getByRole("button", { name: "Create workspace" }).click();
  await expect(page).toHaveURL(/\/onboarding$/, { timeout: 60_000 });
  const ws = new URL(page.url()).pathname.replace(/\/onboarding$/, "");
  await page.goto(`${ws}/settings/api`);

  const makeKey = async (name: string, scopes: string[]) => {
    await vis(page.getByLabel("Name", { exact: true })).fill(name);
    for (const sc of scopes) await vis(page.locator(`input[name=scopes][value="${sc}"]`)).check();
    await vis(page.getByRole("button", { name: "Create API key" })).click();
    const box = vis(page.getByLabel("API key (shown once)"));
    await expect(box).toHaveValue(/^tzak_/, { timeout: 30_000 });
    return box.inputValue();
  };
  const rw = await makeKey("Release script", ["activities:read", "activities:write", "sources:write"]);
  const auth = (k: string) => ({ Authorization: `Bearer ${k}` });

  // Idempotent write: the same Idempotency-Key inserts once.
  const body = { kind: "shipped", title: `Released web 1.8 ${s}` };
  const a = await request.post("/api/v1/activities", { headers: { ...auth(rw), "Idempotency-Key": `rel-${s}` }, data: body });
  expect(a.status()).toBe(201);
  const b = await request.post("/api/v1/activities", { headers: { ...auth(rw), "Idempotency-Key": `rel-${s}` }, data: body });
  expect(b.status()).toBe(200);
  expect((await b.json()).id).toBe((await a.json()).id);
  const list = await (await request.get("/api/v1/activities?limit=5", { headers: auth(rw) })).json();
  expect(list.data.map((x: { title: string }) => x.title)).toContain(body.title);
  expect((await request.get("/api/v1/goals", { headers: auth(rw) })).status()).toBe(403); // no goals:read
  expect((await request.get("/api/v1/me")).status()).toBe(401);
  expect((await request.get("/api/v1/openapi.json")).status()).toBe(200);

  // Webhook: added with a one-time signing secret.
  await vis(page.getByLabel("Endpoint URL (https)")).fill("https://example.com/hooks/truezehn");
  await vis(page.locator('input[name=events][value="activity.created"]')).check();
  await vis(page.getByRole("button", { name: "Add webhook" })).click();
  await expect(vis(page.getByLabel("Signing secret (shown once)"))).toHaveValue(/^whsec_/, { timeout: 30_000 });
  await expect(vis(page.getByText("https://example.com/hooks/truezehn"))).toBeVisible();

  // Custom source: mapping preview, then events in, deduped by id.
  await vis(page.getByLabel("Source name")).fill("Deploy bot");
  await vis(page.getByLabel("Unique id field")).fill("id");
  await vis(page.getByLabel("Title field")).fill("summary");
  await vis(page.getByLabel("Kind field (optional)")).fill("type");
  await vis(page.getByLabel(/Kind values/)).fill("deploy=shipped");
  await vis(page.getByLabel(/Sample event/)).fill('{"id":"d-1","summary":"Deployed api 2.0","type":"deploy"}');
  await vis(page.getByRole("button", { name: "Try mapping" })).click();
  await expect(vis(page.getByLabel("Mapped result"))).toContainText('"kind": "shipped"', { timeout: 30_000 });
  await vis(page.getByRole("button", { name: "Create source" })).click();
  await expect(vis(page.getByText(/sources\/deploy-bot\/events/)).first()).toBeVisible({ timeout: 30_000 });
  const events = [{ id: "d-1", summary: `Deployed api 2.0 ${s}`, type: "deploy" }, { summary: "no id" }];
  const first = await (await request.post("/api/v1/sources/deploy-bot/events", { headers: auth(rw), data: events })).json();
  expect(first).toMatchObject({ inserted: 1, duplicates: 0 });
  expect(first.skipped).toHaveLength(1);
  const again = await (await request.post("/api/v1/sources/deploy-bot/events", { headers: auth(rw), data: events[0] })).json();
  expect(again).toMatchObject({ inserted: 0, duplicates: 1 });

  // Revoking stops the key at once.
  page.on("dialog", (d) => d.accept());
  await vis(page.getByRole("button", { name: "Revoke" })).first().click();
  await expect(page.getByText(/Key revoked/)).toBeVisible({ timeout: 30_000 });
  expect((await request.get("/api/v1/activities", { headers: auth(rw) })).status()).toBe(401);
});
