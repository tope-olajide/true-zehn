import { expect, test } from "@playwright/test";

// Task 20: the bookmarklet/share-target save page prefills from the URL, a bookmarks file imports
// into the Inbox, and the extension API accepts only a valid capture token. Parsers and token
// checks are unit-tested in src/server/library/imports.test.ts.
const APP = process.env.E2E_APP_URL;
test.skip(!APP, "E2E_APP_URL not set (needs a running app with a database)");
test.use({ baseURL: APP });
test.setTimeout(300_000);

test("@FR-040 save page, bookmark import, extension token auth", async ({ page, request }) => {
  const s = Date.now().toString(36);
  const vis = <T extends { filter: (o: { visible: boolean }) => T }>(l: T) => l.filter({ visible: true });

  // The API refuses missing and made-up tokens before doing anything.
  expect((await request.post("/api/v1/library", { data: { url: "https://example.com" } })).status()).toBe(401);
  expect((await request.post("/api/v1/library", { data: { url: "https://example.com" }, headers: { Authorization: `Bearer tzct_${"x".repeat(43)}` } })).status()).toBe(401);

  await page.goto("/register");
  await page.getByLabel("Username", { exact: true }).fill(`cap_${s}`);
  await page.getByLabel("Your name").fill("Ada Capture");
  await page.getByLabel("Password", { exact: true }).fill("a long enough passphrase");
  await page.getByRole("button", { name: "Create account" }).click();
  await page.getByLabel("Workspace name").fill(`Capture ${s}`);
  await page.getByRole("button", { name: "Create workspace" }).click();
  await expect(page).toHaveURL(/\/onboarding$/, { timeout: 60_000 });
  const ws = new URL(page.url()).pathname.replace(/\/onboarding$/, "");

  // Bookmarklet / share target: the link arrives inside shared text.
  await page.goto(`/save?title=${encodeURIComponent("Shared post")}&text=${encodeURIComponent("Worth reading https://example.com/shared-post")}`);
  await expect(page.getByLabel("Link")).toHaveValue("https://example.com/shared-post", { timeout: 30_000 });
  await expect(page.getByLabel(/^Title/)).toHaveValue("Shared post");

  // Import a bookmarks file.
  await page.goto(`${ws}/library/capture`);
  const html = `<DL><p><DT><H3>Reading</H3><DL><p><DT><A HREF="https://example.com/one">One</A><DT><A HREF="https://example.com/two">Two</A><DT><A HREF="http://10.0.0.1/x">Internal</A></DL><p></DL>`;
  await vis(page.getByLabel("File (up to 2 MB)")).setInputFiles({ name: "bookmarks.html", mimeType: "text/html", buffer: Buffer.from(html) });
  await vis(page.getByRole("button", { name: "Import", exact: true })).click();
  await expect(vis(page.getByText(/Added 2 items from your bookmarks/)).first()).toBeVisible({ timeout: 60_000 });
  await expect(vis(page.getByText(/1 skipped/)).first()).toBeVisible();

  // Capture token → extension API saves to this person's Library.
  await vis(page.getByLabel("Token name")).fill("E2E");
  await vis(page.getByRole("button", { name: "Create capture token" })).click();
  const token = (await vis(page.getByLabel("New capture token")).textContent({ timeout: 30_000 }))!.trim();
  expect(token).toMatch(/^tzct_/);
  const res = await request.post("/api/v1/library", { data: { url: "https://example.com/from-extension", title: "From the extension", notes: "selected text" }, headers: { Authorization: `Bearer ${token}` } });
  expect(res.status()).toBe(201);
  expect((await res.json()).url).toContain("/library/");
  const bad = await request.post("/api/v1/library", { data: { url: "https://example.com", extra: 1 }, headers: { Authorization: `Bearer ${token}` } });
  expect(bad.status()).toBe(422);

  await page.goto(`${ws}/library`);
  await expect(vis(page.getByRole("link", { name: "From the extension" }))).toBeVisible({ timeout: 30_000 });
  await expect(vis(page.getByRole("link", { name: "One" }))).toBeVisible();

  // Revoked tokens stop working.
  await page.goto(`${ws}/library/capture`);
  page.once("dialog", (d) => d.accept());
  await vis(page.getByRole("button", { name: /Revoke/ })).first().click();
  await expect(vis(page.getByText("No capture tokens yet."))).toBeVisible({ timeout: 30_000 });
  expect((await request.post("/api/v1/library", { data: { url: "https://example.com/after" }, headers: { Authorization: `Bearer ${token}` } })).status()).toBe(401);
});
