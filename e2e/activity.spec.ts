import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

// Task 10, one two-person journey: filters and saved views work, member pages and the feed never
// show someone else's private records, and private teams stay hidden. Filter parsing, cursors and
// grouping are unit-tested in src/server/activity/filters.test.ts.
const APP = process.env.E2E_APP_URL;
test.skip(!APP, "E2E_APP_URL not set (needs a running app with a database)");
test.use({ baseURL: APP });
test.setTimeout(240_000);
const pw = "a long enough passphrase";

async function register(page: Page, username: string, name: string, path = "/register") {
  await page.goto(path);
  await page.getByLabel("Username", { exact: true }).fill(username);
  await page.getByLabel("Your name").fill(name);
  await page.getByLabel("Password", { exact: true }).fill(pw);
  await page.getByRole("button", { name: "Create account" }).click();
}

async function logWork(page: Page, o: { kind: string; title: string; team?: string; visibility?: string; newProject?: string }) {
  await page.getByRole("button", { name: "Log work", exact: true }).first().click();
  const d = page.getByRole("dialog", { name: "Log work" });
  await d.getByLabel("What kind of update?").selectOption(o.kind);
  await d.getByLabel("Summary").fill(o.title);
  await d.getByLabel("Team").selectOption({ label: o.team ?? "No team" });
  if (o.visibility) await d.getByLabel("Who can see it").selectOption(o.visibility);
  if (o.newProject) await d.getByLabel("Or start a new project").fill(o.newProject);
  await d.getByRole("button", { name: "Log it" }).click();
  await expect(d).toBeHidden({ timeout: 30_000 });
}

async function axe(page: Page) {
  await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== "running"));
  const r = await new AxeBuilder({ page }).exclude("iframe").withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
  expect(r.violations.map((v) => `${v.id}: ${v.nodes[0]?.html} ${v.nodes[0]?.failureSummary}`)).toEqual([]);
}

test("@FR-027 @FR-101 @FR-004 filters and saved views; private records and private teams stay hidden", async ({ page, browser }) => {
  const s = Date.now().toString(36);
  await register(page, `ada_${s}`, "Ada Owner");
  await page.getByLabel("Workspace name").fill(`Feed ${s}`);
  await page.getByRole("button", { name: "Create workspace" }).click();
  await expect(page).toHaveURL(/\/onboarding$/, { timeout: 60_000 });
  const ws = new URL(page.url()).pathname.replace(/\/onboarding$/, "");

  // A private team, then three records: shared, private, and a decision on a new project.
  await page.goto(`${ws}/people`);
  await page.getByRole("button", { name: "New team" }).first().click();
  await page.getByRole("dialog").getByLabel("Team name").fill("Secret Squad");
  await page.getByRole("dialog").getByLabel("Who can see it").selectOption("private");
  await page.getByRole("dialog").getByRole("button", { name: "Create team" }).click();
  await expect(page).toHaveURL(/\/people\/teams\/secret-squad$/, { timeout: 30_000 });
  await page.goto(`${ws}/activity`);
  await logWork(page, { kind: "shipped", title: "Public launch done" });
  await logWork(page, { kind: "progress", title: "My private note", visibility: "private" });
  await logWork(page, { kind: "decision", title: "Chose Postgres", newProject: "Atlas" });
  await page.goto(`${ws}/settings/invites`);
  await page.getByRole("button", { name: "Create invite link" }).click();
  const link = await page.getByRole("textbox", { name: "Invite link" }).inputValue();

  const ctx = await browser.newContext({ baseURL: APP });
  const bea = await ctx.newPage();
  await register(bea, `bea_${s}`, "Bea Viewer", `/register?next=${encodeURIComponent(new URL(link).pathname)}`);
  await bea.getByRole("button", { name: "Join workspace" }).click();
  await expect(bea).toHaveURL(/\/onboarding$/, { timeout: 60_000 });

  // Private team hidden from Bea.
  await bea.goto(`${ws}/people`);
  await expect(bea.getByRole("list", { name: "Org chart" })).toBeVisible({ timeout: 30_000 });
  await expect(bea.getByText("Secret Squad")).toHaveCount(0);

  // Ada's profile shows shared work only.
  await bea.goto(`${ws}/people/ada_${s}`);
  await expect(bea.getByText("Public launch done").first()).toBeVisible({ timeout: 30_000 });
  await expect(bea.getByText("My private note")).toHaveCount(0);

  // The feed: no private records; a category filter; a saved view.
  await bea.goto(`${ws}/activity`);
  await expect(bea.getByText("Chose Postgres").first()).toBeVisible({ timeout: 30_000 });
  await expect(bea.getByText("My private note")).toHaveCount(0);
  await bea.getByLabel("Category").selectOption("decision");
  await bea.getByRole("button", { name: "Apply filters" }).click();
  await expect(bea).toHaveURL(/kind=decision/);
  // Wait for the filtered results to stream in before asserting what is absent.
  await expect(bea.getByText("Chose Postgres").first()).toBeVisible({ timeout: 30_000 });
  await expect(bea.getByText("Public launch done")).toHaveCount(0);
  await expect(bea.getByText("Chose Postgres")).toHaveCount(1); // settled: logged once, shown once
  await bea.getByLabel("Save these filters as").fill("Decisions");
  await bea.getByRole("button", { name: "Save view" }).click();
  const saved = bea.getByRole("list", { name: "Saved views" }).getByRole("link", { name: "Decisions" });
  await expect(saved).toBeVisible({ timeout: 30_000 });
  await bea.goto(`${ws}/activity`);
  await bea.getByRole("list", { name: "Saved views" }).getByRole("link", { name: "Decisions" }).click();
  await expect(bea).toHaveURL(/kind=decision/);
  await bea.getByRole("button", { name: 'Details for "Chose Postgres"' }).click();
  await expect(bea.getByRole("dialog", { name: "Why am I seeing this?" }).getByText("Atlas", { exact: true })).toBeVisible({ timeout: 30_000 });
  await bea.keyboard.press("Escape");
  await axe(bea);

  // Project page.
  await bea.goto(`${ws}/projects`);
  await bea.getByRole("link", { name: "Atlas" }).click();
  await expect(bea.getByRole("heading", { level: 1 })).toContainText("Atlas", { timeout: 30_000 });
  await expect(bea.getByText("Chose Postgres").first()).toBeVisible();
  await ctx.close();

  // Even the author's own profile never lists private items.
  await page.goto(`${ws}/people/ada_${s}`);
  await expect(page.getByText("Public launch done").first()).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText("My private note")).toHaveCount(0);
});
