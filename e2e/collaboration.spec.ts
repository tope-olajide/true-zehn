import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

// Task 28: comments, replies, reactions and @mentions on shared records. Mentions reach only
// people who can see the record. Parsing and thread rules are unit-tested in src/server/collaboration.
const APP = process.env.E2E_APP_URL;
test.skip(!APP, "E2E_APP_URL not set (needs a running app with a database)");
test.use({ baseURL: APP });
test.setTimeout(300_000);
const pw = "a long enough passphrase";
const vis = <T extends { filter: (o: { visible: boolean }) => T }>(l: T) => l.filter({ visible: true });

async function register(page: Page, username: string, name: string, path = "/register") {
  await page.goto(path);
  await page.getByLabel("Username", { exact: true }).fill(username);
  await page.getByLabel("Your name").fill(name);
  await page.getByLabel("Password", { exact: true }).fill(pw);
  await page.getByRole("button", { name: "Create account" }).click();
}

async function logWork(page: Page, o: { kind: string; title: string; visibility?: string }) {
  await vis(page.getByRole("button", { name: "Log work", exact: true })).first().click();
  const d = page.getByRole("dialog", { name: "Log work" });
  await d.getByLabel("What kind of update?").selectOption(o.kind);
  await d.getByLabel("Summary").fill(o.title);
  if (o.visibility) await d.getByLabel("Who can see it").selectOption(o.visibility);
  await d.getByRole("button", { name: "Log it" }).click();
  await expect(d).toBeHidden({ timeout: 30_000 });
}

test("@FR-023 @FR-065 comments, replies, reactions and mentions limited to people who can see the record", async ({ page, browser }) => {
  const s = Date.now().toString(36);
  await register(page, `ada_${s}`, "Ada Owner");
  await page.getByLabel("Workspace name").fill(`Talk ${s}`);
  await page.getByRole("button", { name: "Create workspace" }).click();
  await expect(page).toHaveURL(/\/onboarding$/, { timeout: 60_000 });
  const ws = new URL(page.url()).pathname.replace(/\/onboarding$/, "");

  await page.goto(`${ws}/settings/invites`);
  await page.getByRole("button", { name: "Create invite link" }).click();
  const link = await page.getByRole("textbox", { name: "Invite link" }).inputValue();
  const ctx = await browser.newContext({ baseURL: APP });
  const bea = await ctx.newPage();
  await register(bea, `bea_${s}`, "Bea Member", `/register?next=${encodeURIComponent(new URL(link).pathname)}`);
  await bea.getByRole("button", { name: "Join workspace" }).click();
  await expect(bea).toHaveURL(/\/onboarding$/, { timeout: 60_000 });

  await page.goto(`${ws}/activity`);
  await logWork(page, { kind: "shipped", title: `Shared launch ${s}`, visibility: "workspace" });
  await logWork(page, { kind: "progress", title: `Private note ${s}`, visibility: "private" });

  // Private record: mentioning Bea doesn't notify her (she can't see it).
  await page.goto(`${ws}/activity`);
  await vis(page.getByRole("link", { name: `Private note ${s}` })).first().click();
  await vis(page.getByLabel(/^Comment on/)).fill(`Note to self, cc @bea_${s}`);
  await vis(page.getByRole("button", { name: "Comment", exact: true })).click();
  await expect(page.getByText(/Not notified: @bea_/)).toBeVisible({ timeout: 30_000 });

  // Shared record: a comment that mentions Bea, a reaction.
  await page.goto(`${ws}/activity`);
  await vis(page.getByRole("link", { name: `Shared launch ${s}` })).first().click();
  await vis(page.getByLabel(/^Comment on/)).fill(`Nice work, @bea_${s}. Can you check the docs?`);
  await vis(page.getByRole("button", { name: "Comment", exact: true })).click();
  await expect(page.getByText(/Bea Member was notified/)).toBeVisible({ timeout: 30_000 });
  const recordUrl = page.url();
  await vis(page.getByRole("button", { name: /^Add a reaction to Shared launch/ })).click();
  await page.getByRole("button", { name: "celebrate" }).click();
  await expect(vis(page.getByRole("button", { name: /^celebrate, 1/ }))).toHaveAttribute("aria-pressed", "true", { timeout: 30_000 });
  const r = await new AxeBuilder({ page }).exclude("iframe").withTags(["wcag2a", "wcag2aa", "wcag22aa"]).analyze();
  expect(r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(" | ")}`)).toEqual([]);

  // Bea gets the mention, opens the record and replies.
  await bea.goto(`${ws}/notifications`);
  await expect(bea.getByText(/Ada Owner mentioned you/)).toBeVisible({ timeout: 60_000 });
  await bea.goto(recordUrl);
  await expect(vis(bea.getByText(/Can you check the docs/))).toBeVisible({ timeout: 30_000 });
  await vis(bea.getByRole("button", { name: "Reply" })).first().click();
  await vis(bea.getByLabel("Reply", { exact: true })).fill("On it.");
  await vis(bea.getByRole("button", { name: "Reply", exact: true })).last().click();
  await expect(bea.getByText(/Reply posted/)).toBeVisible({ timeout: 30_000 });
  await expect(vis(bea.getByRole("list", { name: /Replies to Ada Owner/ }))).toContainText("On it.");

  // Bea can't open the private note's discussion at all.
  await page.goto(`${ws}/activity`);
  const privateHref = await vis(page.getByRole("link", { name: `Private note ${s}` })).first().getAttribute("href");
  const privateId = privateHref!.split("/").pop()!;
  await bea.goto(`${ws}/discuss/activity/${privateId}`);
  await expect(bea.getByText("Page not found")).toBeVisible({ timeout: 30_000 });
  await ctx.close();
});
