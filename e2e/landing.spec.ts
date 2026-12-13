import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

test.describe("landing page (Task 3)", () => {
  test.setTimeout(90_000);
  // Deploy previews inject Netlify's review drawer (and its analytics); production doesn't. Block it.
  test.beforeEach(async ({ page }) => {
    await page.route(/\/\.netlify\/scripts\/cdp|app\.netlify\.com\/cdp|cdn\.segment\.com|sessions\.bugsnag\.com/, (r) => r.abort());
  });
  test("renders the hero, sample brief, and every section", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Your team's work has a story");
    await expect(page.getByLabel("Sample Morning Brief")).toBeVisible();
    await expect(page.getByText("Sample", { exact: true }).first()).toBeVisible();
    for (const id of ["product", "how-it-works", "year-in-review"]) {
      await expect(page.locator(`#${id}`)).toBeAttached();
    }
  });

  test("marketing pages, pricing and docs render without a database", async ({ page }) => {
    for (const [path, h1] of [["/features", /one record you can trust/], ["/use-cases", /team's work makes sense/], ["/pricing", /Free while we test/], ["/about", /remembers, with receipts/], ["/docs", /How to use TrueZehn/], ["/docs/getting-started", /Getting started/]] as const) {
      await page.goto(path);
      await expect(page.getByRole("heading", { level: 1 })).toContainText(h1);
    }
    await page.goto("/pricing");
    await expect(page.getByText("Available now")).toBeVisible();
    await expect(page.getByText("Coming soon").first()).toBeVisible();
    await expect(page.getByRole("button", { name: "Pro: coming soon" })).toBeDisabled();
    const r = await new AxeBuilder({ page }).exclude("iframe").withTags(["wcag2a", "wcag2aa", "wcag22aa"]).analyze();
    expect(r.violations.map((v) => `${v.id}: ${v.nodes[0]?.target}`)).toEqual([]);
  });
  test("every in-page link points at an existing section", async ({ page }) => {
    await page.goto("/");
    const hrefs = await page.locator('a[href^="#"]').evaluateAll((as) => as.map((a) => a.getAttribute("href")!));
    expect(hrefs.length).toBeGreaterThan(0);
    for (const href of new Set(hrefs)) {
      await expect(page.locator(href), `${href} target`).toBeAttached();
    }
  });

  test("theme toggle switches between dark and light", async ({ page, isMobile }) => {
    test.skip(isMobile, "covered on desktop");
    await page.goto("/");
    const html = page.locator("html");
    await expect(html).toHaveClass(/dark/);
    await page.getByRole("button", { name: "Switch to light theme" }).click();
    await expect(html).toHaveClass(/light/);
    await page.getByRole("button", { name: "Switch to dark theme" }).click();
    await expect(html).toHaveClass(/dark/);
  });

  for (const theme of ["dark", "light"] as const) {
    test(`has no WCAG A/AA violations in the ${theme} theme`, async ({ page }) => {
      await page.addInitScript((t) => localStorage.setItem("theme", t), theme);
      await page.goto("/");
      await expect(page.locator("html")).toHaveClass(new RegExp(theme));
      const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
      expect(results.violations.map((v) => `${v.id}: ${v.nodes.length} node(s)`)).toEqual([]);
    });
  }

  test("does not overflow horizontally", async ({ page }) => {
    await page.goto("/");
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  });
});
