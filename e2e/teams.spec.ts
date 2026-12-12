import { execSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Browser, type Page } from "@playwright/test";

// Task 5: onboarding, teams, members, roles, invites, profiles, reset links.
// Needs a running app with a database (E2E_APP_URL). Steps that edit the database directly
// (invite expiry, owner promotion for reset links) run only against a local `netlify dev`.
const APP = process.env.E2E_APP_URL;
test.skip(!APP, "E2E_APP_URL not set (needs a running app with a database)");
test.use({ baseURL: APP });
test.describe.configure({ mode: "serial" });
// Dev servers compile each route on first visit; multi-page journeys need room.
test.setTimeout(240_000);
const LOCAL = Boolean(APP && /localhost|127\.0\.0\.1/.test(APP));

const suffix = Date.now().toString(36);
const owner = { username: `own_${suffix}`, name: "Ada Owner" };
const member = { username: `mem_${suffix}`, name: "Bea Member" };
const outsider = { username: `out_${suffix}`, name: "Cy Outsider" };
const password = "a long enough passphrase";
const newPassword = "an even longer passphrase";
let ws = "";
let inviteLink = "";

/** Reads gitignored .env.local (E2E_PREVIEW_OWNER, E2E_PREVIEW_OWNER_PASSWORD) if present. */
function localEnv(): Record<string, string> | null {
  if (!existsSync(".env.local")) return null;
  return Object.fromEntries(
    readFileSync(".env.local", "utf8")
      .split(/\r?\n/)
      .filter((l) => l.includes("=") && !l.startsWith("#"))
      .map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1).trim()]),
  );
}

function sql(query: string) {
  execSync(`netlify database connect --query "${query.replaceAll('"', '\\"')}"`, { stdio: "pipe" });
}

async function register(page: Page, who: { username: string; name: string }, path = "/register") {
  await page.goto(path);
  await page.getByLabel("Username", { exact: true }).fill(who.username);
  await page.getByLabel("Your name").fill(who.name);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Create account" }).click();
}

async function signIn(page: Page, username: string, pw = password) {
  await page.goto("/sign-in");
  await page.getByLabel("Username or email").fill(username);
  await page.getByLabel("Password", { exact: true }).fill(pw);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/sign-in"), { timeout: 60_000 });
}

async function asUser(browser: Browser, username: string) {
  const ctx = await browser.newContext({ baseURL: APP });
  const page = await ctx.newPage();
  await signIn(page, username);
  return { ctx, page };
}

/** Waits for hydration. Deploy previews keep a toolbar connection open, so `networkidle` only works locally. */
async function settle(page: Page) {
  if (LOCAL) await page.waitForLoadState("networkidle");
  else {
    await page.waitForLoadState("load");
    await page.waitForTimeout(1500);
  }
}

async function axe(page: Page, label: string) {
  await settle(page);
  await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== "running"));
  // Deploy previews inject Netlify's toolbar in an iframe; it isn't part of the app.
  const r = await new AxeBuilder({ page }).exclude("iframe").withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
  expect(r.violations.map((v) => `${label} ${v.id}: ${v.nodes[0]?.target}`)).toEqual([]);
}

test("@FR-002 @FR-003 @FR-007 owner creates a workspace and completes onboarding", async ({ page }) => {
  await register(page, owner);
  await expect(page).toHaveURL(/\/app$/, { timeout: 60_000 });
  await page.getByLabel("Workspace name").fill(`Teams ${suffix}`);
  await page.getByRole("button", { name: "Create workspace" }).click();
  await expect(page).toHaveURL(/\/onboarding$/, { timeout: 60_000 });
  ws = new URL(page.url()).pathname.replace(/\/onboarding$/, "");

  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Set up the workspace");
  await axe(page, "onboarding");
  await page.getByLabel("Week starts on").selectOption("1");
  await page.getByRole("button", { name: "Save and continue" }).click();

  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Your team", { timeout: 30_000 });
  await page.getByLabel("Team name").fill("Platform");
  await page.getByRole("button", { name: "Create team and continue" }).click();

  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Your role", { timeout: 30_000 });
  await page.getByLabel("Engineering").check();
  await page.getByRole("button", { name: "Save and continue" }).click();

  await expect(page.getByRole("heading", { level: 1 })).toHaveText("About you", { timeout: 30_000 });
  await page.getByLabel("Title (optional)").fill("Engineering lead");
  await page.getByRole("button", { name: "Save and continue" }).click();

  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Your morning routine", { timeout: 30_000 });
  await page.getByRole("button", { name: "Save and continue" }).click();

  await expect(page.getByRole("heading", { level: 1 })).toHaveText("You're set", { timeout: 30_000 });
  await page.getByRole("button", { name: "Open my Morning Brief" }).click();
  await expect(page).toHaveURL(new RegExp(`${ws}/today$`), { timeout: 30_000 });
  await page.goto(ws);
  await expect(page.getByText("Finish setting up")).toHaveCount(0);

  // Data survives a reload: the team exists and the owner leads it.
  await page.goto(`${ws}/people`);
  await expect(page.getByRole("link", { name: "Platform" })).toBeVisible();
  await expect(page.getByText("You lead")).toBeVisible();
});

test("@FR-101 owner creates a private team and a nested sub-team", async ({ page }) => {
  await signIn(page, owner.username);
  await page.goto(`${ws}/people`);
  await settle(page);
  await page.getByRole("button", { name: "New team" }).first().click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Team name").fill("Leadership");
  await dialog.getByLabel("Who can see it").selectOption("private");
  await dialog.getByRole("button", { name: "Create team" }).click();
  await expect(page).toHaveURL(new RegExp(`${ws}/people/teams/leadership$`), { timeout: 30_000 });
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Private");

  await page.goto(`${ws}/people/teams/platform`);
  await settle(page);
  await page.getByRole("button", { name: "Add sub-team" }).click();
  await page.getByRole("dialog").getByLabel("Team name").fill("API");
  await page.getByRole("dialog").getByRole("button", { name: "Create team" }).click();
  await expect(page).toHaveURL(new RegExp(`${ws}/people/teams/api$`), { timeout: 30_000 });
  await expect(page.getByRole("navigation", { name: "breadcrumb" })).toContainText("Platform");
  await axe(page, "team page");
});

test("@FR-005 owner creates an invite link; a second user registers and joins by link", async ({ page, browser }) => {
  await signIn(page, owner.username);
  await page.goto(`${ws}/settings/invites`);
  await page.getByLabel("Add to team").selectOption({ label: "Platform" });
  await page.getByRole("button", { name: "Create invite link" }).click();
  const linkInput = page.getByRole("textbox", { name: "Invite link" });
  await expect(linkInput).toBeVisible({ timeout: 30_000 });
  inviteLink = await linkInput.inputValue();
  expect(inviteLink).toMatch(/\/join\/[A-Za-z0-9_-]{43}$/);
  await expect(page.getByText("Email invites: Not configured")).toBeVisible();
  await axe(page, "invites");

  const ctx = await browser.newContext({ baseURL: APP });
  const b = await ctx.newPage();
  const joinPath = new URL(inviteLink).pathname;
  await b.goto(joinPath);
  await expect(b.getByText(`Teams ${suffix}`)).toBeVisible();
  await axe(b, "join");
  await b.getByRole("link", { name: "Create an account to join" }).click();
  await expect(b).toHaveURL(/\/register\?next=/);
  await b.getByLabel("Username", { exact: true }).fill(member.username);
  await b.getByLabel("Your name").fill(member.name);
  await b.getByLabel("Password", { exact: true }).fill(password);
  await b.getByRole("button", { name: "Create account" }).click();
  await expect(b).toHaveURL(new RegExp(`${joinPath}$`), { timeout: 60_000 });
  await b.getByRole("button", { name: "Join workspace" }).click();
  await expect(b).toHaveURL(new RegExp(`${ws}/onboarding$`), { timeout: 60_000 });
  // Members skip the workspace step and are already on the invite's team.
  await expect(b.getByRole("heading", { level: 1 })).toHaveText("Your team");
  await expect(b.getByText("You're on Platform.")).toBeVisible();
  await ctx.close();
});

test("@FR-005 a used-up invite link can't be reused", async ({ page }) => {
  await page.goto(new URL(inviteLink).pathname);
  await expect(page.getByText("already been used")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole("button", { name: "Join workspace" })).toHaveCount(0);
});

test("@FR-005 an expired invite link can't be used", async ({ page }) => {
  test.skip(!LOCAL, "edits the database directly; local only");
  await signIn(page, owner.username);
  await page.goto(`${ws}/settings/invites`);
  await page.getByLabel("Can be used by").selectOption("5");
  await page.getByLabel("Note for yourself (optional)").fill(`expire-${suffix}`);
  await page.getByRole("button", { name: "Create invite link" }).click();
  const link = await page.getByRole("textbox", { name: "Invite link" }).inputValue();
  sql(`UPDATE invites SET expires_at = now() - interval '1 minute' WHERE note = 'expire-${suffix}'`);
  await page.goto(new URL(link).pathname);
  await expect(page.getByText("has expired")).toBeVisible({ timeout: 30_000 });
});

test("@FR-101 private teams stay hidden from people outside them", async ({ browser }) => {
  const { ctx, page } = await asUser(browser, member.username);
  await page.goto(`${ws}/people`);
  await expect(page.getByRole("link", { name: "Platform" })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole("link", { name: "API" })).toBeVisible();
  await expect(page.getByText("Leadership")).toHaveCount(0);
  // Direct URL answers like a missing page.
  await page.goto(`${ws}/people/teams/leadership`);
  await expect(page.getByText("Page not found")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText("Leadership")).toHaveCount(0);
  // Profiles never list hidden teams either.
  await page.goto(`${ws}/people/${owner.username}`);
  await expect(page.getByRole("heading", { level: 1 })).toContainText(owner.name);
  await expect(page.getByText("Engineering lead")).toBeVisible();
  await expect(page.getByText("Leadership")).toHaveCount(0);
  await axe(page, "profile");

  // Members can join and leave open teams.
  await page.goto(`${ws}/people/teams/api`);
  await settle(page);
  await page.getByRole("button", { name: "Join team" }).click();
  await expect(page.getByRole("button", { name: "Leave team" })).toBeVisible({ timeout: 30_000 });
  await page.getByRole("button", { name: "Leave team" }).click();
  await expect(page.getByRole("button", { name: "Join team" })).toBeVisible({ timeout: 30_000 });
  await ctx.close();
});

test("@FR-006 @FR-074 owner changes a role; the change is enforced and audited", async ({ page, browser }) => {
  await signIn(page, owner.username);
  await page.goto(`${ws}/settings/members`);
  await settle(page);
  await axe(page, "members");
  // The owner can't change their own role (no select for themselves).
  await expect(page.getByLabel(`Role for ${owner.name}`)).toHaveCount(0);
  await page.getByLabel(`Role for ${member.name}`).selectOption("read_only");
  await expect(page.getByText("Member updated")).toBeVisible({ timeout: 30_000 });
  await page.reload();
  await expect(page.getByLabel(`Role for ${member.name}`)).toHaveValue("read_only");

  const { ctx, page: b } = await asUser(browser, member.username);
  await b.goto(`${ws}/settings`);
  const nav = b.getByRole("navigation", { name: "Settings sections" });
  await expect(nav.getByRole("link", { name: "Your profile" })).toBeVisible({ timeout: 30_000 });
  await expect(nav.getByRole("link", { name: "Invites" })).toHaveCount(0);
  await b.goto(`${ws}/settings/invites`);
  await expect(b.getByText("Page not found")).toBeVisible({ timeout: 30_000 });
  await b.goto(`${ws}/people/teams/api`);
  await expect(b.getByRole("heading", { level: 1 })).toContainText("API", { timeout: 30_000 });
  await expect(b.getByRole("button", { name: "Join team" })).toHaveCount(0);
  await ctx.close();

  await page.goto(`${ws}/settings/audit`);
  await expect(page.getByText("Changed a role")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText("Member → Read-only")).toBeVisible();
  await expect(page.getByText("Joined with an invite link")).toBeVisible();
});

test("@FR-007 profile edits persist across reloads", async ({ page }) => {
  await signIn(page, member.username);
  await page.goto(`${ws}/settings`);
  await settle(page);
  await page.getByLabel("Title").fill("Designer");
  await page.getByLabel("Bio").fill("I draw the boxes.");
  await page.getByLabel("Manager").selectOption({ label: `${owner.name} (@${owner.username})` });
  await page.getByRole("button", { name: "Save profile" }).click();
  await expect(page.getByText("Profile saved")).toBeVisible({ timeout: 30_000 });
  await page.reload();
  await expect(page.getByLabel("Bio")).toHaveValue("I draw the boxes.");
  await axe(page, "settings profile");
  await page.goto(`${ws}/people/${member.username}`);
  await expect(page.getByText("I draw the boxes.")).toBeVisible();
  await expect(page.getByRole("link", { name: owner.name })).toBeVisible();
});

test("@FR-004 people outside the workspace can't see its teams", async ({ page }) => {
  await register(page, outsider);
  await expect(page).toHaveURL(/\/app$/, { timeout: 60_000 });
  await page.goto(`${ws}/people/teams/platform`);
  await expect(page.getByText("Workspace not found")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText("Platform")).toHaveCount(0);
});

test("@FR-092 owner issues a one-time reset link; it sets a new password once", async ({ page, browser }) => {
  // Remote runs sign in as the instance owner from .env.local; local runs promote the test owner.
  const remoteOwner = !LOCAL ? localEnv() : null;
  test.skip(!LOCAL && !remoteOwner?.E2E_PREVIEW_OWNER_PASSWORD, "needs an instance owner account");
  if (LOCAL) sql(`UPDATE "user" SET instance_role = 'owner' WHERE username = '${owner.username}'`);
  try {
    if (remoteOwner) await signIn(page, remoteOwner.E2E_PREVIEW_OWNER, remoteOwner.E2E_PREVIEW_OWNER_PASSWORD);
    else await signIn(page, owner.username);
    await page.goto("/admin");
    await page.getByLabel("Username").fill(member.username);
    await page.getByRole("button", { name: "Create reset link" }).click();
    const input = page.getByRole("textbox", { name: /One-time link for/ });
    await expect(input).toBeVisible({ timeout: 30_000 });
    const link = new URL(await input.inputValue()).pathname;

    const ctx = await browser.newContext({ baseURL: APP });
    const b = await ctx.newPage();
    await b.goto(link);
    await axe(b, "reset");
    await b.getByLabel("New password").fill(newPassword);
    await b.getByRole("button", { name: "Save new password" }).click();
    await expect(b).toHaveURL(/\/sign-in\?reset=1/, { timeout: 30_000 });
    await expect(b.getByText("Password updated")).toBeVisible();
    await expect(b.getByLabel("Username or email")).toHaveValue(member.username);
    await b.getByLabel("Password", { exact: true }).fill(newPassword);
    await b.getByRole("button", { name: "Sign in" }).click();
    await b.waitForURL((u) => !u.pathname.startsWith("/sign-in"), { timeout: 60_000 });
    // The link works once.
    await b.goto(link);
    await expect(b.getByText("already been used")).toBeVisible({ timeout: 30_000 });
    await ctx.close();
  } finally {
    if (LOCAL) sql(`UPDATE "user" SET instance_role = 'user' WHERE username = '${owner.username}'`);
  }
});
