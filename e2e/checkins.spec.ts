import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

// Task 9, one journey with two people: a blocker in Ada's check-in reaches Bea's Morning Brief,
// Ada's plan shows in Bea's What's next, and Ada's private reflection never appears to Bea.
// Rules (privacy stripping, schedules, leave, follow-up) are unit-tested in src/server/checkins.
const APP = process.env.E2E_APP_URL;
test.skip(!APP, "E2E_APP_URL not set (needs a running app with a database)");
test.use({ baseURL: APP });
test.setTimeout(180_000);

const pw = "a long enough passphrase";

async function register(page: Page, username: string, name: string, path = "/register") {
  await page.goto(path);
  await page.getByLabel("Username", { exact: true }).fill(username);
  await page.getByLabel("Your name").fill(name);
  await page.getByLabel("Password", { exact: true }).fill(pw);
  await page.getByRole("button", { name: "Create account" }).click();
}

async function axe(page: Page) {
  await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== "running"));
  const r = await new AxeBuilder({ page }).exclude("iframe").withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
  expect(r.violations.map((v) => `${v.id}: ${v.nodes[0]?.html} ${v.nodes[0]?.failureSummary}`)).toEqual([]);
}

test("@FR-017 @FR-018 @FR-021 @FR-096 a blocker reaches a teammate's brief; private reflection stays private", async ({ page, browser }) => {
  const s = Date.now().toString(36);
  // Ada: workspace and team.
  await register(page, `ada_${s}`, "Ada Lead");
  await page.getByLabel("Workspace name").fill(`Checkins ${s}`);
  await page.getByRole("button", { name: "Create workspace" }).click();
  await expect(page).toHaveURL(/\/onboarding$/, { timeout: 60_000 });
  const ws = new URL(page.url()).pathname.replace(/\/onboarding$/, "");
  await page.goto(`${ws}/people`);
  await page.getByRole("button", { name: "New team" }).first().click();
  await page.getByRole("dialog").getByLabel("Team name").fill("Core");
  await page.getByRole("dialog").getByRole("button", { name: "Create team" }).click();
  await expect(page).toHaveURL(/\/people\/teams\/core$/, { timeout: 30_000 });
  await page.goto(`${ws}/settings/invites`);
  await page.getByLabel("Add to team").selectOption({ label: "Core" });
  await page.getByRole("button", { name: "Create invite link" }).click();
  const link = await page.getByRole("textbox", { name: "Invite link" }).inputValue();

  // Bea joins Core by link.
  const ctx = await browser.newContext({ baseURL: APP });
  const bea = await ctx.newPage();
  await register(bea, `bea_${s}`, "Bea Mate", `/register?next=${encodeURIComponent(new URL(link).pathname)}`);
  await bea.getByRole("button", { name: "Join workspace" }).click();
  await expect(bea).toHaveURL(/\/onboarding$/, { timeout: 60_000 });

  // Ada checks in with a blocker waiting on Bea and a private reflection.
  await page.goto(`${ws}/check-ins`);
  await page.getByLabel("What did you get done?").fill("Shipped the login page");
  await page.getByLabel("What's your plan for today?").fill("- Write the API docs\n- Review Bea's PR");
  await page.getByLabel("Blocker 1", { exact: true }).fill("Need staging API keys");
  await page.getByLabel("Waiting on (blocker 1)").selectOption({ label: "Waiting on Bea Mate" });
  await page.getByLabel("Private reflection").fill("Feeling stretched this week");
  await page.getByLabel("Energy 2 of 5").check();
  await page.getByRole("button", { name: "Check in" }).click();
  await expect(page.getByText("Checked in", { exact: true })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText("Feeling stretched this week")).toBeVisible(); // the author sees it
  await axe(page);

  // Bea's Morning Brief: the blocker is in Your attention, the plan in What's next.
  await bea.goto(`${ws}/today`);
  const attention = bea.locator("[data-slot=card]", { has: bea.getByText("Your attention", { exact: true }) });
  await expect(attention.getByText("Need staging API keys")).toBeVisible({ timeout: 30_000 });
  await attention.getByRole("button", { name: 'Why am I seeing "Need staging API keys"?' }).click();
  await expect(bea.getByRole("dialog", { name: "Why am I seeing this?" }).getByText("Ada Lead is waiting on you.")).toBeVisible();
  await bea.keyboard.press("Escape");
  const next = bea.locator("[data-slot=card]", { has: bea.getByText("What's next", { exact: true }) });
  await expect(next.getByText("Write the API docs (+1 more)")).toBeVisible();

  // Bea's team view shows Ada's words, never her reflection or energy.
  await bea.goto(`${ws}/check-ins/team`);
  await expect(bea.getByText("Shipped the login page")).toBeVisible({ timeout: 30_000 });
  await expect(bea.getByText("Need staging API keys").first()).toBeVisible();
  await expect(bea.getByText("Feeling stretched this week")).toHaveCount(0);
  await expect(bea.getByText(/Energy/)).toHaveCount(0);
  await axe(bea);
  await ctx.close();
});
