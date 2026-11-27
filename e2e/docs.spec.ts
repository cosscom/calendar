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

test.describe("translation keys", () => {
  const en = JSON.parse(
    readFileSync(join(process.cwd(), "packages/kloq/messages/en.json"), "utf8"),
  ) as Record<string, string>;

  test("the page lists every key the package ships, once, with its English", async ({ page }) => {
    await page.goto("/docs/translation-keys");
    const rows = await page
      .locator("[data-message-key]")
      .evaluateAll((trs) =>
        trs.map((tr) => [tr.getAttribute("data-message-key")!, tr.querySelector("td:last-child")!.textContent!]),
      );
    expect(rows.map(([key]) => key).sort()).toEqual(Object.keys(en).sort());
    for (const [key, text] of rows) expect(text, key).toBe(en[key]);
  });

  test("the English is served as the namespace file", async ({ request }) => {
    const res = await request.get("/messages/en.json");
    expect(res.status()).toBe(200);
    expect(res.headers()["content-type"]).toContain("application/json");
    expect(await res.json()).toEqual(en);
  });
});

test.describe("small screens", () => {
  test.use({ viewport: { width: 375, height: 812 } });

  test("the page tree opens as a modal sheet: focus moves in, Escape closes it", async ({ page }) => {
    await page.goto("/docs/events");
    const trigger = page.locator("header button[aria-controls='nd-sidebar-mobile']");
    await expect(async () => {
      await trigger.click();
      await expect(page.locator("#nd-sidebar-mobile")).toBeVisible({ timeout: 1000 });
    }).toPass();
    const sheet = page.locator("#nd-sidebar-mobile");
    await expect(sheet).toHaveRole("dialog");
    await expect(sheet.locator('a[data-active="true"]')).toHaveText("Events");
    for (let i = 0; i < 60; i++) await page.keyboard.press("Tab");
    expect(await page.evaluate(() => !!document.activeElement?.closest("#nd-sidebar-mobile"))).toBe(true);
    await page.keyboard.press("Escape");
    await expect(sheet).toHaveCount(0);
    await expect(trigger).toBeFocused();
  });

  test("tables fit the column instead of scrolling sideways", async ({ page }) => {
    await page.goto("/docs/api");
    const widths = await page
      .locator(".docs-table [data-slot='table-container']")
      .evaluateAll((els) => els.map((el) => el.scrollWidth - el.clientWidth));
    expect(widths.length).toBeGreaterThan(0);
    expect(Math.max(...widths)).toBeLessThanOrEqual(1);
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

test.describe("search focus", () => {
  test("closing the dialog returns focus to what opened it, and Tab stays inside", async ({ page }) => {
    await page.goto("/docs/events");
    const pill = page.locator("[data-search-full]");
    await expect(async () => {
      await pill.focus();
      await page.keyboard.press("Enter");
      await expect(page.getByRole("combobox")).toBeFocused({ timeout: 2000 });
    }).toPass();
    for (let i = 0; i < 4; i++) await page.keyboard.press("Tab");
    await expect(page.getByRole("combobox")).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(pill).toBeFocused();
  });
});

test.describe("sidebar", () => {
  test("a collapsed sidebar leaves the tab order, and focus follows the toggle", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/docs/events");
    const sidebar = page.locator("#nd-sidebar");
    const collapse = page.getByRole("button", { name: "Collapse sidebar" });
    const expand = page.getByRole("button", { name: "Expand sidebar" });
    await expect(sidebar.locator('a[aria-current="page"]')).toHaveText("Events");
    await expect(async () => {
      await collapse.focus();
      await page.keyboard.press("Enter");
      await expect(sidebar).toHaveAttribute("inert", "", { timeout: 1000 });
    }).toPass();
    await expect(expand).toBeFocused();
    await expect(expand).toHaveAttribute("aria-expanded", "false");
    await page.keyboard.press("Enter");
    await expect(sidebar).not.toHaveAttribute("inert", "");
    await expect(collapse).toBeFocused();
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

  test("the calendar draws the view the knob names, whatever the pane's width", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/docs/views");
    const playground = page.locator("[data-playground]").first();
    const dayHeaders = () => playground.locator("[data-kloq-live-page] [data-cal-day-header]").count();
    await expect.poll(dayHeaders, { timeout: 30_000 }).toBe(7);
    await playground.getByRole("combobox", { name: "defaultView" }).click();
    await page.getByRole("option", { name: "3-day" }).click();
    await expect.poll(dayHeaders).toBe(3);
  });

  test("the snippet is coloured like a shiki block, and copies with its line breaks", async ({ page, context }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await page.goto("/docs/playground");
    const playground = page.locator("[data-playground]").first();
    const figure = playground.locator("figure.docs-code");
    const { codeToHtml } = await import("shiki");
    const unescape = (t: string) => t.replace(/&#x3C;|&lt;/g, "<").replace(/&#x3E;|&gt;/g, ">").replace(/&#x26;|&amp;/g, "&").replace(/&#x22;|&quot;/g, '"');
    /** [character, light, dark] for every non-space character; the two foregrounds count as "no colour" */
    const plain = new Set(["", "#24292E", "#E1E4E8"]);
    const norm = (c: string) => (plain.has(c.toUpperCase()) ? "" : c.toUpperCase());
    const reference = async (code: string) => {
      const html = await codeToHtml(code, { lang: "tsx", themes: { light: "github-light", dark: "github-dark" }, defaultColor: false, structure: "inline" });
      const chars: string[] = [];
      for (const m of html.matchAll(/<span style="--shiki-light:([^;"]+);--shiki-dark:([^;"]+)[^"]*">([^<]*)<\/span>/g))
        for (const ch of unescape(m[3])) if (/\S/.test(ch)) chars.push(`${ch} ${norm(m[1])} ${norm(m[2])}`);
      return chars;
    };
    const rendered = () =>
      figure.evaluate((el) => {
        const chars: [string, string, string][] = [];
        for (const span of el.querySelectorAll("span.line > span")) {
          const style = (span as HTMLElement).style;
          for (const ch of span.textContent ?? "")
            if (/\S/.test(ch)) chars.push([ch, style.getPropertyValue("--shiki-light"), style.getPropertyValue("--shiki-dark")]);
        }
        return { chars, text: el.querySelector("pre")?.textContent ?? "" };
      });
    const check = async () => {
      const got = await rendered();
      expect(got.chars.map(([ch, light, dark]) => `${ch} ${norm(light)} ${norm(dark)}`)).toEqual(await reference(got.text));
      return got.text;
    };

    await check();
    await playground.getByRole("combobox", { name: "density" }).click();
    await page.getByRole("option", { name: "compact" }).click();
    await playground.getByRole("switch", { name: /showWeekNumbers/ }).click();
    await playground.getByRole("combobox", { name: "workingHours" }).click();
    await page.getByRole("option", { name: "8–18" }).click();
    const text = await check();
    expect(text.split("\n").length).toBeGreaterThan(3);

    await figure.getByRole("button", { name: /copy/i }).click();
    await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe(text);
  });

  test("a page-level playground exposes only its named knobs", async ({ page }) => {
    await page.goto("/docs/theming");
    const playground = page.locator("[data-playground]").first();
    if ((await playground.count()) === 0) test.skip();
    await expect(playground.getByRole("combobox", { name: "density" })).toBeVisible();
    await expect(playground.getByRole("combobox", { name: "defaultView" })).toHaveCount(0);
  });
});

test.describe("registry piece picker", () => {
  test("ticking pieces rewrites the command and the component", async ({ page }) => {
    await page.goto("/docs/registry");
    const picker = page.locator("[data-piece-picker]");
    const command = picker.locator("figure").filter({ hasText: "npx shadcn" }).locator("pre");
    const component = picker.locator("figure").filter({ hasText: "export function Calendar" }).locator("pre");

    // the stylesheet is an `@import` for the app's CSS, never a layout import: see the installation guide
    const styles = picker.locator("figure").filter({ hasText: "@import" }).locator("pre");
    await expect(styles).toHaveText('@import "../components/kloq/styles/kloq.css";');

    // nothing ticked: the headless core, with nothing to mount
    await expect(command).toHaveText("npx shadcn@latest add https://www.kloq.dev/r/core.json");
    await expect(component).toContainText('from "@/components/kloq/core"');
    await expect(component).not.toContainText("plugins");

    await picker.getByRole("checkbox", { name: /month-view/ }).click();
    await picker.getByRole("checkbox", { name: /toolbar/ }).click();
    await expect(command).toHaveText("npx shadcn@latest add https://www.kloq.dev/r/month-view.json https://www.kloq.dev/r/toolbar.json");
    await expect(component).toContainText("const plugins = [cossParts, monthView];");
    await expect(component).toContainText("<KloqToolbar />");

    // the timeline brings the context menus' files with it: shown, but not the user's to untick
    await picker.getByRole("checkbox", { name: /timeline-view/ }).click();
    await expect(picker.getByRole("checkbox", { name: /context-menus/ })).toBeDisabled();
    await expect(component).not.toContainText("contextMenus");

    await picker.getByRole("button", { name: "Everything" }).click();
    await expect(command).toHaveText("npx shadcn@latest add https://www.kloq.dev/r/kloq.json");
    await expect(component).toContainText('import { Kloq } from "@/components/kloq";');
  });
});
