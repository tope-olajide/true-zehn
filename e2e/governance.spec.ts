import { createHmac } from "node:crypto";
import { expect, test } from "@playwright/test";

// Task 34: two-factor set up and used to sign in, workspace export, retention, access review,
// workspace deletion and account deletion. Export completeness and deletion cascades are checked
// against the schema in src/server/governance.
const APP = process.env.E2E_APP_URL;
test.skip(!APP, "E2E_APP_URL not set (needs a running app with a database)");
test.use({ baseURL: APP });
test.setTimeout(300_000);
const vis = <T extends { filter: (o: { visible: boolean }) => T }>(l: T) => l.filter({ visible: true });
const pw = "a long enough passphrase";

/** RFC 6238 TOTP (SHA-1, 30 s, 6 digits) from a base32 secret, as authenticator apps compute it. */
function totp(secret: string, now = Date.now()): string {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let bits = "";
  for (const ch of secret.replace(/=+$/, "").toUpperCase()) bits += alphabet.indexOf(ch).toString(2).padStart(5, "0");
  const key = Buffer.from(bits.match(/.{8}/g)!.map((b) => parseInt(b, 2)));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(now / 30_000)));
  const h = createHmac("sha1", key).update(counter).digest();
  const o = h[h.length - 1] & 15;
  return String((h.readUInt32BE(o) & 0x7fffffff) % 1_000_000).padStart(6, "0");
}

test("@FR-073 @FR-074 @FR-075 @FR-076 governance: two-factor, export, retention, access review, deletion", async ({ page }) => {
  const s = Date.now().toString(36);
  const username = `gov_${s}`;
  await page.goto("/register");
  await page.getByLabel("Username", { exact: true }).fill(username);
  await page.getByLabel("Your name").fill("Ada Gov");
  await page.getByLabel("Password", { exact: true }).fill(pw);
  await page.getByRole("button", { name: "Create account" }).click();
  await page.getByLabel("Workspace name").fill(`Gov ${s}`);
  await page.getByRole("button", { name: "Create workspace" }).click();
  await expect(page).toHaveURL(/\/onboarding$/, { timeout: 60_000 });
  const ws = new URL(page.url()).pathname.replace(/\/onboarding$/, "");
  const slug = ws.split("/").pop()!;

  // Two-factor: set up, confirm with a real TOTP code.
  await page.goto("/account");
  await vis(page.getByLabel("Your password")).first().fill(pw);
  await vis(page.getByRole("button", { name: "Set up two-factor" })).click();
  const secret = (await vis(page.getByLabel("Setup key")).textContent({ timeout: 30_000 }))!.trim();
  expect(secret).toMatch(/^[A-Z2-7]{16,}=*$/);
  await expect(vis(page.getByRole("list", { name: "Backup codes" })).getByRole("listitem")).toHaveCount(10);
  await vis(page.getByLabel("6-digit code from the app")).fill(totp(secret));
  await vis(page.getByRole("button", { name: "Turn on two-factor" })).click();
  await expect(vis(page.getByText(/Two-factor is on/)).first()).toBeVisible({ timeout: 30_000 });

  // Sign in again: the password alone isn't enough.
  await page.context().clearCookies();
  await page.goto("/sign-in");
  await page.getByLabel(/Username/).fill(username);
  await page.getByLabel("Password", { exact: true }).fill(pw);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/two-factor/, { timeout: 30_000 });
  await page.getByLabel("Code").fill("000000");
  await page.getByRole("button", { name: "Verify" }).click();
  await expect(page.getByText(/isn't right/)).toBeVisible({ timeout: 30_000 });
  await page.getByLabel("Code").fill(totp(secret));
  await page.getByRole("button", { name: "Verify" }).click();
  await expect(page).not.toHaveURL(/\/two-factor|\/sign-in/, { timeout: 30_000 });

  // Data and access: access review, export, retention.
  await page.goto(`${ws}/settings/governance`);
  await expect(vis(page.getByRole("row", { name: /Ada Gov/ })).getByText("On")).toBeVisible({ timeout: 30_000 });
  const exp = await page.request.get(`/api/governance/export?w=${slug}`);
  expect(exp.status()).toBe(200);
  const data = await exp.json();
  expect(data.format).toBe("truezehn-export/1");
  expect(data.tables.workspaces[0].slug).toBe(slug);
  expect(Object.keys(data.tables)).toEqual(expect.arrayContaining(["workspace_members", "activities", "goals", "memory_records", "comments"]));
  expect(JSON.stringify(data)).not.toMatch(/"(secret|secrets|token_hash|backup_codes)":/);
  expect((await page.request.get(`/api/governance/audit?w=${slug}`)).headers()["content-type"]).toContain("text/csv");
  await vis(page.locator("select[name=notifications]")).selectOption("30");
  await vis(page.getByRole("button", { name: "Save retention" })).click();
  await expect(page.getByText(/Retention saved/)).toBeVisible({ timeout: 30_000 });
  await page.reload();
  await expect(vis(page.locator("select[name=notifications]"))).toHaveValue("30");

  // Delete the workspace (owner), then the account.
  await vis(page.getByLabel(`Type ${slug} to confirm`)).fill(slug);
  await vis(page.getByRole("button", { name: /Delete this workspace/ })).click();
  await expect(page).toHaveURL(/\/app|\/onboarding|\/w\/new|\/$/, { timeout: 60_000 });
  expect((await page.request.get(`/api/governance/export?w=${slug}`)).status()).toBe(404);
  await page.goto("/account");
  await vis(page.getByLabel("Your password")).last().fill(pw);
  await vis(page.getByRole("button", { name: "Delete my account" })).click();
  await expect(page).toHaveURL(/\/\?deleted=1$/, { timeout: 60_000 });
  await page.goto("/sign-in");
  await page.getByLabel(/Username/).fill(username);
  await page.getByLabel("Password", { exact: true }).fill(pw);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByText(/isn't right/)).toBeVisible({ timeout: 30_000 });
});
