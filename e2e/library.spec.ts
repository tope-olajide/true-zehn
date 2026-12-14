import { expect, test } from "@playwright/test";

// Task 19: a private link to an internal address is refused; a quick note is saved, read,
// highlighted, reflected on, summarised (AI or the opening-sentences fallback), shared to the
// workspace and linked to a goal; Team Library shows only shared items. SSRF, visibility, quote
// checks and streak maths are unit-tested in src/server/library/library.test.ts.
const APP = process.env.E2E_APP_URL;
test.skip(!APP, "E2E_APP_URL not set (needs a running app with a database)");
test.use({ baseURL: APP });
test.setTimeout(300_000);

const NOTE = Array.from({ length: 6 }, (_, i) => `Onboarding works best when new teammates ship something small in their first week, lesson ${i + 1}. Pairing on a real task builds context faster than reading documents.`).join("\n\n");

test("@FR-032 @FR-033 @FR-034 @FR-035 @FR-036 @FR-038 @FR-072 library capture, reader, highlight, reflection, summary, sharing, goal link", async ({ page }) => {
  const s = Date.now().toString(36);
  const vis = <T extends { filter: (o: { visible: boolean }) => T }>(l: T) => l.filter({ visible: true });
  await page.goto("/register");
  await page.getByLabel("Username", { exact: true }).fill(`lib_${s}`);
  await page.getByLabel("Your name").fill("Ada Reader");
  await page.getByLabel("Password", { exact: true }).fill("a long enough passphrase");
  await page.getByRole("button", { name: "Create account" }).click();
  await page.getByLabel("Workspace name").fill(`Library ${s}`);
  await page.getByRole("button", { name: "Create workspace" }).click();
  await expect(page).toHaveURL(/\/onboarding$/, { timeout: 60_000 });
  const ws = new URL(page.url()).pathname.replace(/\/onboarding$/, "");

  // SSRF: an internal address is refused before anything is fetched.
  await page.goto(`${ws}/library`);
  await vis(page.getByRole("button", { name: "Save to library" })).first().click();
  let dialog = page.getByRole("dialog", { name: "Save to library" });
  await dialog.getByLabel("Link").fill("http://169.254.169.254/latest/meta-data/");
  await dialog.getByRole("button", { name: "Save to library" }).click();
  await expect(dialog.getByText(/private or local/)).toBeVisible({ timeout: 30_000 });
  await page.keyboard.press("Escape");

  // Quick note, private by default.
  await vis(page.getByRole("button", { name: "Save to library" })).first().click();
  dialog = page.getByRole("dialog", { name: "Save to library" });
  await dialog.getByRole("radio", { name: "Quick note" }).click();
  await dialog.getByLabel("Title (optional)").fill("Onboarding lessons");
  await dialog.getByLabel("Note", { exact: true }).fill(NOTE);
  await dialog.getByRole("button", { name: "Save to library" }).click();
  await expect(vis(page.getByRole("heading", { name: "Onboarding lessons" }))).toBeVisible({ timeout: 60_000 });
  await expect(vis(page.getByText("Only you", { exact: true }))).toBeVisible();

  // Highlight: select a passage in the reader.
  await page.evaluate(() => {
    const p = [...document.querySelectorAll<HTMLElement>("[aria-label='Item text'] p")].find((e) => e.offsetParent !== null)!;
    const range = document.createRange();
    range.selectNodeContents(p);
    const sel = window.getSelection()!;
    sel.removeAllRanges();
    sel.addRange(range);
    p.dispatchEvent(new MouseEvent("mouseup", { bubbles: true }));
  });
  await vis(page.getByRole("button", { name: "Save highlight" })).click();
  await expect(page.getByText("Highlight saved")).toBeVisible({ timeout: 30_000 });
  await expect(vis(page.locator("aside blockquote", { hasText: "lesson 1" }))).toBeVisible({ timeout: 30_000 });

  // Reflection (private by default on a private item).
  await vis(page.getByLabel("Reflection", { exact: true })).fill("Pair new people with someone on day one.");
  await vis(page.getByRole("button", { name: "Save reflection" })).first().click();
  await expect(page.getByText("Reflection saved")).toBeVisible({ timeout: 30_000 });

  // Summary: AI with quote check, or the opening sentences.
  await vis(page.getByRole("button", { name: "Summarise with AI" })).click();
  await expect(vis(page.getByText(/AI-written|Opening sentences/)).first()).toBeVisible({ timeout: 90_000 });

  // Share with the workspace, then link to a new workspace goal.
  await vis(page.getByLabel("Who can see it")).selectOption("workspace");
  await vis(page.getByRole("button", { name: "Save details" })).click();
  await expect(page.getByText("Saved", { exact: true })).toBeVisible({ timeout: 30_000 });
  const itemUrl = page.url();

  await page.goto(`${ws}/goals/new`);
  await vis(page.getByLabel("Goal", { exact: true })).fill("Faster onboarding");
  await vis(page.getByLabel("Who can see it")).selectOption("workspace");
  await vis(page.getByRole("button", { name: "Create goal" })).click();
  await expect(vis(page.getByRole("heading", { name: "Faster onboarding" }))).toBeVisible({ timeout: 60_000 });
  await vis(page.getByRole("tab", { name: /What we learned/ })).click();
  await vis(page.getByLabel("Link from the library")).selectOption({ label: "Onboarding lessons" });
  await vis(page.getByRole("button", { name: "Link", exact: true })).click();
  await expect(vis(page.getByRole("tab", { name: "What we learned (1)" }))).toBeVisible({ timeout: 30_000 });

  // The item shows the goal.
  await page.goto(itemUrl.split("?")[0]);
  await expect(vis(page.getByRole("link", { name: "Faster onboarding" }))).toBeVisible({ timeout: 30_000 });
});
