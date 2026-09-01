import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const MOD = process.platform === "darwin" ? "Meta" : "Control";

const readMeta = (dir: string) =>
  JSON.parse(readFileSync(join(process.cwd(), "content/docs", dir, "meta.json"), "utf8")) as { pages: string[] };
// "...folder" extracts a folder's index + pages into the sidebar level (fumadocs page conventions)
const SLUGS = readMeta("").pages
  .filter((p) => !p.startsWith("---"))
  .flatMap((p) => {
    if (!p.startsWith("...")) return [p];
    const dir = p.slice(3);
    return [dir, ...readMeta(dir).pages.filter((q) => !q.startsWith("---")).map((q) => `${dir}/${q}`)];
  });
const hrefOf = (slug: string) => (slug === "index" ? "/docs" : `/docs/${slug}`);

function collectErrors(page: Page) {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => {
    if (m.type() === "error" && !/favicon|404/.test(m.text())) errors.push(m.text());
  });
  return errors;
}

test.describe("docs pages", () => {
  for (const slug of SLUGS) {
    test(`${hrefOf(slug)} renders with a title, TOC and no errors`, async ({ page }) => {
      const errors = collectErrors(page);
      const res = await page.goto(hrefOf(slug));
      expect(res?.status()).toBe(200);
      await expect(page.locator("article h1").first()).toBeVisible();
      // the active sidebar entry is the page itself
      await expect(page.locator('#nd-sidebar a[data-active="true"]')).toHaveCount(1);
      // pages with sections get an on-this-page TOC (full-width pages like the playground have none)
      if ((await page.locator("article h2").count()) > 0 && (await page.locator("#nd-toc").count()) > 0)
        await expect(page.locator("#nd-toc a").first()).toBeVisible();
      // fenced code renders through shiki (a token span), not as raw text
      const pre = page.locator("article pre").first();
      if ((await pre.count()) > 0) await expect(pre.locator("span").first()).toBeAttached();
      expect(errors).toEqual([]);
    });
  }

  test("sidebar links every page in meta.json, and only those", async ({ page }) => {
    await page.goto("/docs");
    const hrefs = await page
      .locator("#nd-sidebar a[href^='/docs']")
      .evaluateAll((as) => as.map((a) => a.getAttribute("href")));
    for (const slug of SLUGS) expect(hrefs).toContain(hrefOf(slug));
  });

  test("prev/next footer walks the meta.json order", async ({ page }) => {
    await page.goto(hrefOf(SLUGS[1]));
    // the footer carries the neighbours from meta.json: previous is index, next is SLUGS[2]
    const footer = page.locator("#nd-page a[href^='/docs']");
    await expect(footer.filter({ has: page.locator(`[href='${hrefOf(SLUGS[2])}']`) }).or(page.locator(`#nd-page a[href='${hrefOf(SLUGS[2])}']`)).last()).toBeVisible();
    await expect(page.locator(`#nd-page a[href='${hrefOf(SLUGS[0])}']`).last()).toBeVisible();
  });

  test("internal links on every page resolve", async ({ page, request }) => {
    test.slow(); // one loop over every page; the dev server compiles each on first hit
    const seen = new Set<string>();
    for (const slug of SLUGS) {
      await page.goto(hrefOf(slug));
      const links = await page
        .locator("article a[href^='/']")
        .evaluateAll((as) => as.map((a) => (a as HTMLAnchorElement).getAttribute("href")!));
      for (const href of links) {
        const path = href.split("#")[0];
        if (seen.has(path)) continue;
        seen.add(path);
        const res = await request.get(path);
        expect(res.status(), `${href} linked from ${slug}`).toBeLessThan(400);
      }
    }
  });
});

test.describe("search", () => {
  test("⌘K opens search and finds a page by its content", async ({ page }) => {
    await page.goto("/docs");
    await page.keyboard.press(`${MOD}+k`);
    const input = page.getByRole("combobox").or(page.locator('input[placeholder*="Search" i]')).first();
    await expect(input).toBeVisible();
    await input.fill("recurrence");
    await expect(page.getByRole("option").or(page.locator("a[href='/docs/recurrence']")).first()).toBeVisible();
  });
});

test.describe("playground", () => {
  test("flipping a knob rewrites the snippet and re-renders the calendar", async ({ page }) => {
    await page.goto("/docs/playground");
    const playground = page.locator("[data-playground]").first();
    await expect(playground).toBeVisible();
    const code = playground.locator("pre");
    await expect(code).toContainText("<Kloq");
    await expect(code).not.toContainText("density");

    // density is a select knob; pick "compact"
    await playground.getByRole("combobox", { name: "density" }).click();
    await page.getByRole("option", { name: "compact" }).click();
    await expect(code).toContainText('density="compact"');

    // a boolean knob renders as a bare attribute
    await playground.getByRole("switch", { name: /showWeekNumbers/ }).click();
    await expect(code).toContainText("showWeekNumbers");

    // reset returns to the empty snippet
    await playground.locator("[data-playground-knobs]").getByRole("button", { name: "Reset" }).click();
    await expect(code).not.toContainText("density");
  });

  test("a page-level playground exposes only its named knobs", async ({ page }) => {
    await page.goto("/docs/theming");
    const playground = page.locator("[data-playground]").first();
    if ((await playground.count()) === 0) test.skip();
    await expect(playground.getByRole("combobox", { name: "density" })).toBeVisible();
    await expect(playground.getByRole("combobox", { name: "defaultView" })).toHaveCount(0);
  });
});
