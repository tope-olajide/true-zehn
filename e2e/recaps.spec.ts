import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

// Task 25: preview the numbers, generate a recap (AI story or listed moments), see "How this was
// counted", write a reflection, export Markdown; the contribution record is private; an empty
// period shows the insufficient-data path. Maths and checks are unit-tested in src/server/recaps.
const APP = process.env.E2E_APP_URL;
test.skip(!APP, "E2E_APP_URL not set (needs a running app with a database)");
test.use({ baseURL: APP });
test.setTimeout(300_000);

test("@FR-056 @FR-057 @FR-058 @FR-059 @FR-060 @FR-061 @FR-062 @FR-067 @FR-102 recaps: preview, generate, counted, reflection, exports, story, share and revoke", async ({ page }) => {
  const s = Date.now().toString(36);
  const vis = <T extends { filter: (o: { visible: boolean }) => T }>(l: T) => l.filter({ visible: true });
  await page.goto("/register");
  await page.getByLabel("Username", { exact: true }).fill(`rc_${s}`);
  await page.getByLabel("Your name").fill("Ada Recap");
  await page.getByLabel("Password", { exact: true }).fill("a long enough passphrase");
  await page.getByRole("button", { name: "Create account" }).click();
  await page.getByLabel("Workspace name").fill(`Recap ${s}`);
  await page.getByRole("button", { name: "Create workspace" }).click();
  await expect(page).toHaveURL(/\/onboarding$/, { timeout: 60_000 });
  const ws = new URL(page.url()).pathname.replace(/\/onboarding$/, "");

  // Empty period first: honest "not enough" path.
  await page.goto(`${ws}/recaps/new`);
  await vis(page.getByRole("button", { name: "Generate recap" })).click();
  await expect(vis(page.getByText(/Not enough happened/)).first()).toBeVisible({ timeout: 90_000 });

  for (const [kind, title] of [["shipped", "Shipped invoices v2"], ["shipped", "Shipped the onboarding checklist"], ["decision", "Chose Postgres for search"]] as const) {
    await page.goto(`${ws}/today`);
    await vis(page.getByRole("button", { name: "Log work", exact: true })).first().click();
    const dialog = page.getByRole("dialog", { name: "Log work" });
    await dialog.getByLabel("What kind of update?").selectOption(kind);
    await dialog.getByLabel("Summary").fill(title);
    await dialog.getByRole("button", { name: "Log it" }).click();
    await expect(dialog).toBeHidden({ timeout: 30_000 });
  }

  await page.goto(`${ws}/recaps/new`);
  await vis(page.getByRole("button", { name: "Preview the numbers" })).click();
  await expect(vis(page.getByText(/Preview:/))).toBeVisible({ timeout: 60_000 });
  await expect(vis(page.getByText("things shipped")).first()).toBeVisible();

  await vis(page.getByRole("button", { name: "Generate recap" })).click();
  await expect(vis(page.getByRole("heading", { name: "The story" }))).toBeVisible({ timeout: 90_000 });
  await expect(vis(page.getByText(/AI interpretation|Listed from records/)).first()).toBeVisible();
  await vis(page.getByText("How this was counted")).first().click();
  await expect(vis(page.getByText(/Work logged as Shipped/))).toBeVisible();
  await vis(page.getByLabel(/Your reflection/)).fill("A good week for invoices.");
  await vis(page.getByRole("button", { name: "Save reflection" })).click();
  await expect(page.getByText("Reflection saved")).toBeVisible({ timeout: 30_000 });
  const md = await page.request.get(await vis(page.getByRole("link", { name: "Markdown" })).getAttribute("href") ?? "");
  expect(md.status()).toBe(200);
  expect(await md.text()).toContain("A good week for invoices.");

  await page.goto(`${ws}/recaps/contribution`);
  await vis(page.getByRole("button", { name: "Build my contribution record" })).click();
  await expect(vis(page.getByText("Contribution record · private"))).toBeVisible({ timeout: 90_000 });
  const contributionUrl = page.url();

  // Task 26: PDF, story mode (keyboard), share link (public, no sign-in), revoke.
  const pdf = await page.request.get(await vis(page.getByRole("link", { name: "PDF" })).getAttribute("href") ?? "");
  expect(pdf.status()).toBe(200);
  expect(pdf.headers()["content-type"]).toContain("application/pdf");

  await vis(page.getByRole("link", { name: "Play story" })).click();
  const story = page.getByRole("dialog", { name: /Story:/ });
  await expect(story).toBeVisible({ timeout: 30_000 });
  await expect(story.getByText(/^1 \/ \d+$/)).toBeVisible();
  await page.keyboard.press("ArrowRight");
  await expect(story.getByText(/^2 \/ \d+$/)).toBeVisible();
  await expect(story.getByRole("heading", { name: "By the numbers" })).toBeVisible();
  await page.keyboard.press("End");
  await expect(story.getByRole("heading", { name: "That's the story" })).toBeVisible();
  const axe = await new AxeBuilder({ page }).exclude("iframe").withTags(["wcag2a", "wcag2aa", "wcag22aa"]).analyze();
  expect(axe.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(" | ")}`)).toEqual([]);
  await page.keyboard.press("Escape");
  await expect(page).toHaveURL(contributionUrl.split("?")[0], { timeout: 30_000 });

  await vis(page.getByRole("button", { name: "Create share link" })).click();
  await page.getByRole("button", { name: "Create link" }).click();
  const link = vis(page.getByLabel("Read-only link"));
  await expect(link).toHaveValue(/\/r\/[A-Za-z0-9_-]{32}$/, { timeout: 30_000 });
  const shareUrl = await link.inputValue();

  const anon = await page.context().browser()!.newContext();
  const pub = await anon.newPage();
  await pub.goto(shareUrl);
  await expect(pub.getByRole("heading", { level: 1 })).toContainText("Contribution record");
  await expect(pub.getByText(/Read-only copy shared from TrueZehn/)).toBeVisible();
  const pubAxe = await new AxeBuilder({ page: pub }).exclude("iframe").withTags(["wcag2a", "wcag2aa", "wcag22aa"]).analyze();
  expect(pubAxe.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(" | ")}`)).toEqual([]);
  expect((await pub.request.get(`${shareUrl}/pdf`)).status()).toBe(200);
  expect((await pub.request.get(`${shareUrl}/opengraph-image`)).status()).toBe(200);

  await vis(page.getByRole("button", { name: "Stop sharing" })).click();
  await expect(page.getByText(/Link turned off/)).toBeVisible({ timeout: 30_000 });
  // Streaming may already have sent a 200, so check what the visitor sees, and the PDF's status.
  await pub.goto(shareUrl);
  await expect(pub.getByText("Page not found")).toBeVisible({ timeout: 30_000 });
  await expect(pub.getByText(/Read-only copy shared from TrueZehn/)).toHaveCount(0);
  expect((await pub.request.get(`${shareUrl}/pdf`)).status()).toBe(404);
  await anon.close();
});

test("@FR-060 compare two recaps", async ({ page }) => {
  const s = Date.now().toString(36);
  const vis = <T extends { filter: (o: { visible: boolean }) => T }>(l: T) => l.filter({ visible: true });
  await page.goto("/register");
  await page.getByLabel("Username", { exact: true }).fill(`rx_${s}`);
  await page.getByLabel("Your name").fill("Ada Compare");
  await page.getByLabel("Password", { exact: true }).fill("a long enough passphrase");
  await page.getByRole("button", { name: "Create account" }).click();
  await page.getByLabel("Workspace name").fill(`Compare ${s}`);
  await page.getByRole("button", { name: "Create workspace" }).click();
  await expect(page).toHaveURL(/\/onboarding$/, { timeout: 60_000 });
  const ws = new URL(page.url()).pathname.replace(/\/onboarding$/, "");
  for (const period of ["week", "month"]) {
    await page.goto(`${ws}/recaps/new`);
    await vis(page.getByLabel("Period")).selectOption(period);
    await vis(page.getByRole("button", { name: "Generate recap" })).click();
    await expect(page).toHaveURL(/\/recaps\/[0-9a-f-]{36}/, { timeout: 90_000 });
  }
  await page.goto(`${ws}/recaps/compare`);
  await expect(vis(page.getByRole("table"))).toBeVisible({ timeout: 30_000 });
  await expect(vis(page.getByRole("columnheader", { name: "Change" }))).toBeVisible();
});

test("@FR-083 weekly recap routine is off by default and can be turned on", async ({ page }) => {
  const s = Date.now().toString(36);
  const vis = <T extends { filter: (o: { visible: boolean }) => T }>(l: T) => l.filter({ visible: true });
  await page.goto("/register");
  await page.getByLabel("Username", { exact: true }).fill(`rw_${s}`);
  await page.getByLabel("Your name").fill("Ada Weekly");
  await page.getByLabel("Password", { exact: true }).fill("a long enough passphrase");
  await page.getByRole("button", { name: "Create account" }).click();
  await page.getByLabel("Workspace name").fill(`Weekly ${s}`);
  await page.getByRole("button", { name: "Create workspace" }).click();
  await expect(page).toHaveURL(/\/onboarding$/, { timeout: 60_000 });
  const ws = new URL(page.url()).pathname.replace(/\/onboarding$/, "");

  await page.goto(`${ws}/settings/routine`);
  const recap = vis(page.getByLabel(/Weekly recap of my work/));
  await expect(recap).not.toBeChecked();
  await recap.click();
  await vis(page.getByRole("button", { name: "Save routine" })).click();
  await expect(page.getByText("Morning routine saved")).toBeVisible({ timeout: 30_000 });
  await page.reload();
  await expect(vis(page.getByLabel(/Weekly recap of my work/))).toBeChecked();
});
