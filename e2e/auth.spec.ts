import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

// Signed-in journeys need the database, so they run against `netlify dev` (or a deploy) via E2E_APP_URL.
// Locally: start `netlify dev`, raise the sign-up limits in the local DB, then
//   $env:E2E_APP_URL="http://localhost:8888"; npx playwright test e2e/auth.spec.ts --project desktop
const APP = process.env.E2E_APP_URL;
test.skip(!APP, "E2E_APP_URL not set (needs a running app with a database)");
test.use({ baseURL: APP });
test.describe.configure({ mode: "serial" });

const suffix = Date.now().toString(36);
const username = `e2e_${suffix}`;
const password = "a long enough passphrase";
let workspaceUrl = "";

async function register(page: Page, name = username) {
  await page.goto("/register");
  await page.getByLabel("Username", { exact: true }).fill(name);
  await page.getByLabel("Your name").fill("Ada Tester");
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Create account" }).click();
}

test("@FR-092 register with username only, then create a workspace @FR-001 @FR-002", async ({ page }) => {
  await register(page);
  await expect(page).toHaveURL(/\/app$/, { timeout: 60_000 });
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Welcome, Ada");

  await page.getByLabel("Workspace name").fill(`E2E Team ${suffix}`);
  await page.getByRole("button", { name: "Create workspace" }).click();
  // A new workspace starts onboarding (Task 5).
  await expect(page).toHaveURL(/\/w\/e2e-team-[^/]+\/onboarding$/, { timeout: 60_000 });
  workspaceUrl = new URL(page.url()).pathname.replace(/\/onboarding$/, "");
  await page.goto(workspaceUrl);

  await expect(page.getByRole("heading", { level: 1 })).toContainText("Welcome, Ada");
  await expect(page.getByRole("navigation", { name: "Workspace navigation" }).or(page.getByLabel("Workspace navigation"))).toBeVisible();
  await expect(page.getByText(`@${username}`).first()).toBeVisible();
});

test("jump menu opens with Ctrl+K and lists shipped modules only", async ({ page }) => {
  await page.goto("/sign-in");
  await page.getByLabel("Username or email").fill(username);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL(/\/w\//, { timeout: 60_000 });
  // Wait for hydration: the shortcut listener is attached on the client.
  await expect(page.getByRole("button", { name: /Jump to/ })).toBeVisible({ timeout: 60_000 });
  await page.waitForLoadState("networkidle");
  await page.keyboard.press("Control+k");
  const dialog = page.getByRole("dialog", { name: "Jump menu" });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("option", { name: "Home" })).toBeVisible();
  // Unfinished modules never appear (cut line).
  await expect(dialog.getByRole("option", { name: "Recaps" })).toHaveCount(0);
  await page.keyboard.press("Escape");
});

test("@FR-070 signed-out visitors are sent to sign-in and returned afterwards", async ({ page }) => {
  await page.goto(workspaceUrl);
  await expect(page).toHaveURL(/\/sign-in\?next=/);
  await page.getByLabel("Username or email").fill(username.toUpperCase());
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(new RegExp(`${workspaceUrl}$`), { timeout: 60_000 });
});

test("@FR-004 a non-member gets a 404 for someone else's workspace", async ({ page }) => {
  await register(page, `e2e_other_${suffix}`);
  await expect(page).toHaveURL(/\/app$/, { timeout: 60_000 });
  // With streaming, the status is sent before notFound() resolves inside Suspense, so assert on content:
  // the not-found page renders and nothing from the other workspace is shown.
  await page.goto(workspaceUrl);
  await expect(page.getByText("Workspace not found")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText(`E2E Team ${suffix}`)).toHaveCount(0);
  await expect(page.locator('meta[name="robots"][content*="noindex"]').first()).toBeAttached();
});

test("@FR-092 duplicate usernames are rejected with a clear message", async ({ page }) => {
  await register(page);
  await expect(page.getByText("That username is taken. Try another.")).toBeVisible({ timeout: 60_000 });
});

test("@FR-090 public HTTP sign-up and profile updates are closed; only the forms work", async ({ request }) => {
  // Next.js answers 404 for disabled paths. `netlify dev` can mask that as an empty 200 when it emulates the
  // rate-limit rewrite, so assert on the outcome: no account or user data comes back.
  const signUp = await request.post("/api/auth/sign-up/email", {
    data: { email: `x_${suffix}@example.com`, password, name: "Bot", username: `bot_${suffix}` },
    headers: { origin: APP! },
  });
  expect([404, 200]).toContain(signUp.status());
  expect(await signUp.text()).not.toContain(`bot_${suffix}`);
  const update = await request.post("/api/auth/update-user", { data: { username: "hijack" }, headers: { origin: APP! } });
  expect(await update.text()).not.toContain("hijack");
  // The bot account must not exist: signing in with it fails.
  const signIn = await request.post("/api/auth/sign-in/username", {
    data: { username: `bot_${suffix}`, password },
    headers: { origin: APP! },
  });
  const signInBody = await signIn.text();
  expect(signInBody).not.toContain(`bot_${suffix}`);
  expect(signInBody).not.toContain('"token"');
});

test("@FR-090 repeated wrong passwords lock the account temporarily", async ({ page }) => {
  await page.goto("/sign-in");
  await page.waitForLoadState("networkidle");
  const submit = async (pw: string) => {
    await page.getByLabel("Username or email").fill(username);
    await page.getByLabel("Password", { exact: true }).fill(pw);
    // Wait for the server action round trip so each attempt is counted once.
    await Promise.all([
      page.waitForResponse((r) => r.request().method() === "POST" && new URL(r.url()).pathname === "/sign-in"),
      page.getByRole("button", { name: "Sign in" }).click(),
    ]);
    await expect(page.getByRole("button", { name: "Sign in" })).toBeEnabled();
  };
  for (let i = 0; i < 5; i++) {
    await submit("wrong password here");
    await expect(page.locator("[data-slot=alert]")).toBeVisible({ timeout: 30_000 });
  }
  await submit(password);
  await expect(page.locator("[data-slot=alert]")).toContainText("Too many failed attempts", { timeout: 30_000 });
});

test("auth pages have no WCAG A/AA violations", async ({ page }) => {
  for (const path of ["/sign-in", "/register", "/setup"]) {
    await page.goto(path);
    await page.waitForLoadState("networkidle");
    // Deploy previews inject Netlify's toolbar in an iframe; it isn't part of the app.
    const r = await new AxeBuilder({ page }).exclude("iframe").withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
    expect(r.violations.map((v) => `${path} ${v.id}`)).toEqual([]);
  }
});
