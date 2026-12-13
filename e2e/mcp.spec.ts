import { expect, test } from "@playwright/test";

// Task 33: the MCP endpoint lists tools, runs agent_briefing and drift_check against a real
// decision, and refuses tools the key's scopes don't cover. The CLI is unit-tested against a local
// server in src/server/mcp; drift fixtures are there too.
const APP = process.env.E2E_APP_URL;
test.skip(!APP, "E2E_APP_URL not set (needs a running app with a database)");
test.use({ baseURL: APP });
test.setTimeout(240_000);
const vis = <T extends { filter: (o: { visible: boolean }) => T }>(l: T) => l.filter({ visible: true });

test("@FR-055 @FR-068 @FR-100 MCP tools: briefing, drift check, scope refusals", async ({ page, request }) => {
  const s = Date.now().toString(36);
  await page.goto("/register");
  await page.getByLabel("Username", { exact: true }).fill(`mcp_${s}`);
  await page.getByLabel("Your name").fill("Ada Mcp");
  await page.getByLabel("Password", { exact: true }).fill("a long enough passphrase");
  await page.getByRole("button", { name: "Create account" }).click();
  await page.getByLabel("Workspace name").fill(`Mcp ${s}`);
  await page.getByRole("button", { name: "Create workspace" }).click();
  await expect(page).toHaveURL(/\/onboarding$/, { timeout: 60_000 });
  const ws = new URL(page.url()).pathname.replace(/\/onboarding$/, "");

  await page.goto(`${ws}/memory/new`);
  await vis(page.getByLabel("Title")).fill("Use Postgres full-text search for invoices");
  await vis(page.getByLabel(/^Decision/)).fill("Postgres tsvector columns. Avoid Elasticsearch for invoice search.");
  await vis(page.getByLabel("Who can see it")).selectOption("workspace");
  await vis(page.getByRole("button", { name: "Save to Memory" })).click();
  await expect(vis(page.getByRole("heading", { name: "Use Postgres full-text search for invoices" }))).toBeVisible({ timeout: 60_000 });

  await page.goto(`${ws}/settings/api`);
  await vis(page.getByLabel("Name", { exact: true })).fill("Claude");
  for (const sc of ["activities:read", "memory:read"]) await vis(page.locator(`input[name=scopes][value="${sc}"]`)).check();
  await vis(page.getByRole("button", { name: "Create API key" })).click();
  const box = vis(page.getByLabel("API key (shown once)"));
  await expect(box).toHaveValue(/^tzak_/, { timeout: 30_000 });
  const key = await box.inputValue();
  await expect(vis(page.getByText(/\/api\/mcp/)).first()).toBeVisible();

  let id = 0;
  const rpc = async (method: string, params: Record<string, unknown> = {}, k = key) => {
    const r = await request.post("/api/mcp", { headers: { Authorization: `Bearer ${k}`, Accept: "application/json, text/event-stream", "Content-Type": "application/json" }, data: { jsonrpc: "2.0", id: ++id, method, params } });
    return { status: r.status(), body: await r.json().catch(() => ({})) };
  };
  const init = await rpc("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "e2e", version: "1" } });
  expect(init.status).toBe(200);
  expect(init.body.result.serverInfo.name).toBe("truezehn");
  const tools = await rpc("tools/list");
  expect(tools.body.result.tools.map((t: { name: string }) => t.name)).toEqual(expect.arrayContaining(["agent_briefing", "drift_check", "log_work", "post_goal_update"]));

  const brief = await rpc("tools/call", { name: "agent_briefing", arguments: {} });
  expect(brief.body.result.content[0].text).toContain("Use Postgres full-text search for invoices");
  const drift = JSON.parse((await rpc("tools/call", { name: "drift_check", arguments: { plan: "Add Elasticsearch to speed up invoice search" } })).body.result.content[0].text);
  expect(drift.verdict).toBe("conflict");
  expect(drift.conflicts[0].title).toBe("Use Postgres full-text search for invoices");

  const write = await rpc("tools/call", { name: "log_work", arguments: { kind: "shipped", title: "Should not be logged" } });
  expect(write.body.result.isError).toBe(true);
  expect(write.body.result.content[0].text).toMatch(/activities:write/);
  expect((await rpc("tools/list", {}, `tzak_${"x".repeat(43)}`)).status).toBe(401);
  expect((await request.get("/api/mcp")).status()).toBe(405);
  expect((await request.get("/cli/truezehn.mjs")).status()).toBe(200);
});
