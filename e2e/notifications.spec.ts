import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

// Task 13: a blocker notification reaches the person it waits on and opens the blocker.
// Preference resolution (quiet hours, focus, snooze, mute, digest) is unit-tested in
// src/server/notifications/prefs.test.ts.
const APP = process.env.E2E_APP_URL;
test.skip(!APP, "E2E_APP_URL not set (needs a running app with a database)");
test.use({ baseURL: APP });
test.setTimeout(300_000);
const pw = "a long enough passphrase";

async function register(page: Page, username: string, name: string, path = "/register") {
  await page.goto(path);
  await page.getByLabel("Username", { exact: true }).fill(username);
  await page.getByLabel("Your name").fill(name);
  await page.getByLabel("Password", { exact: true }).fill(pw);
  await page.getByRole("button", { name: "Create account" }).click();
}

test("@FR-066 @FR-078 @FR-079 a blocker notification opens the blocker; read state persists", async ({ page, browser }) => {
  const s = Date.now().toString(36);
  await register(page, `ada_${s}`, "Ada Sender");
  await page.getByLabel("Workspace name").fill(`Notify ${s}`);
  await page.getByRole("button", { name: "Create workspace" }).click();
  await expect(page).toHaveURL(/\/onboarding$/, { timeout: 60_000 });
  const ws = new URL(page.url()).pathname.replace(/\/onboarding$/, "");
  await page.goto(`${ws}/settings/invites`);
  await page.getByRole("button", { name: "Create invite link" }).click();
  const link = await page.getByRole("textbox", { name: "Invite link" }).inputValue();

  const ctx = await browser.newContext({ baseURL: APP });
  const bea = await ctx.newPage();
  await register(bea, `bea_${s}`, "Bea Receiver", `/register?next=${encodeURIComponent(new URL(link).pathname)}`);
  await bea.getByRole("button", { name: "Join workspace" }).click();
  await expect(bea).toHaveURL(/\/onboarding$/, { timeout: 60_000 });

  // Ada logs a blocker waiting on Bea.
  await page.goto(`${ws}/activity`);
  await page.getByRole("button", { name: "Log work", exact: true }).first().click();
  const d = page.getByRole("dialog", { name: "Log work" });
  await d.getByLabel("What kind of update?").selectOption("blocker");
  await d.getByLabel("Summary").fill("Need the staging database password");
  await d.getByLabel("Waiting on").selectOption({ label: `Bea Receiver (@bea_${s})` });
  await d.getByRole("button", { name: "Log it" }).click();
  await expect(d).toBeHidden({ timeout: 30_000 });

  // Bea sees the bell count, opens it, and lands on the blocker.
  await bea.goto(`${ws}/today`);
  const bell = bea.getByRole("button", { name: /Notifications, 1 unread/ });
  await expect(bell).toBeVisible({ timeout: 30_000 });
  await bell.click();
  await bea.getByRole("button", { name: /Ada Sender is waiting on you/ }).click();
  await expect(bea).toHaveURL(/\/activity\/[0-9a-f-]{36}$/, { timeout: 30_000 });
  await expect(bea.getByRole("heading", { level: 1 })).toHaveText("Need the staging database password");
  await expect(bea.getByRole("button", { name: "Notifications" })).toBeVisible({ timeout: 30_000 }); // no unread left

  // The centre keeps it, read, with a filter; unread toggles back.
  await bea.goto(`${ws}/notifications`);
  await expect(bea.getByRole("link", { name: "Ada Sender is waiting on you" })).toBeVisible({ timeout: 30_000 });
  await bea.getByRole("button", { name: "Mark unread" }).click();
  await expect(bea.getByText("Unread", { exact: true }).first()).toBeVisible({ timeout: 30_000 });
  await bea.getByRole("link", { name: "Needs you" }).click();
  await expect(bea).toHaveURL(/category=needs_you/);
  await expect(bea.getByRole("link", { name: "Ada Sender is waiting on you" })).toBeVisible({ timeout: 30_000 });
  await bea.waitForFunction(() => document.getAnimations().every((a) => a.playState !== "running"));
  const r = await new AxeBuilder({ page: bea }).exclude("iframe").withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
  expect(r.violations.map((v) => `${v.id}: ${v.nodes[0]?.html}`)).toEqual([]);

  // Preferences save.
  await bea.goto(`${ws}/settings/notifications`);
  await bea.getByLabel("Quiet hours", { exact: true }).click();
  await bea.getByRole("button", { name: "Save preferences" }).click();
  await expect(bea.getByText("Notification preferences saved")).toBeVisible({ timeout: 30_000 });
  await ctx.close();
});
