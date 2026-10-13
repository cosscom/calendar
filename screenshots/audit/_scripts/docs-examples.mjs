// Audit sweep for the docs examples (gallery, 17 example pages, the two inline demos).
//
//   ROUND=1 node screenshots/audit/_scripts/docs-examples.mjs
//   → screenshots/audit/round-$ROUND/docs-examples/NN-surface-state--<scheme>-<width>.png
//   → screenshots/audit/round-$ROUND/docs-examples/_metrics.json
//
// Optional: ONLY=booking-page,gallery  COMBOS=light-1440,dark-375  JOBS=3

import { chromium } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const BASE = process.env.KLOQ_URL ?? "http://localhost:3217";
const ROUND = process.env.ROUND ?? "1";
const OUT = path.join(ROOT, `screenshots/audit/round-${ROUND}/docs-examples`);
const ONLY = process.env.ONLY?.split(",");
const COMBOS = process.env.COMBOS?.split(",");
const JOBS = Number(process.env.JOBS ?? 3);
fs.mkdirSync(OUT, { recursive: true });

const WIDTHS = [
  { w: 320, h: 568 },
  { w: 360, h: 740 },
  { w: 375, h: 812 },
  { w: 768, h: 1024 },
  { w: 1440, h: 900 },
];
const SCHEMES = ["light", "dark"];
// every combo runs with reduced motion (stable pixels); these two also run with motion allowed
const MOTION = ["light-1440", "dark-375"];

const EXAMPLES = [
  "booking-page",
  "team-schedule",
  "room-booking",
  "shift-roster",
  "conference-agenda",
  "app-shell",
  "server-sync",
  "range-fetching",
  "url-state",
  "custom-persistence",
  "ics-import-export",
  "custom-event-block",
  "multi-timezone",
  "linked-calendars",
  "recurring-events",
  "commands-and-keys",
  "quick-add-planner",
];
const num = (slug) => String(EXAMPLES.indexOf(slug) + 2).padStart(2, "0");
const wants = (name) => !ONLY || ONLY.includes(name);

const metrics = { round: Number(ROUND), pages: [], gallery: [], shots: 0 };

async function settle(page, ms = 500) {
  // a page mid-crash never settles its fonts; don't wait on it for ever
  await Promise.race([page.evaluate(() => document.fonts.ready), page.waitForTimeout(10_000)]).catch(() => {});
  await page.waitForTimeout(ms);
}

/** Everything interactive in the frame that is not calendar internals. */
const inventory = (frameSel) => {
  const frame = document.querySelector(frameSel);
  if (!frame) return null;
  const fr = frame.getBoundingClientRect();
  const visible = (el) => {
    const r = el.getBoundingClientRect();
    const s = getComputedStyle(el);
    return r.width > 0 && r.height > 0 && s.visibility !== "hidden" && s.display !== "none";
  };
  const inCal = (el) => el.closest("[data-cal-scroll],[data-cal-day-header],[data-cal-lane],[data-slot=timeline]");
  // content of a horizontal scroller (the frame's tab strip) is reachable, not clipped
  const inScroller = (el) => {
    for (let p = el.parentElement; p && p !== frame; p = p.parentElement)
      if (/auto|scroll/.test(getComputedStyle(p).overflowX)) return true;
    return false;
  };
  const controls = [...frame.querySelectorAll("button,a[href],input,select,textarea,[role=button],[role=switch],[role=checkbox],[role=slider],[role=combobox],[role=tab]")]
    .filter((el) => visible(el) && !inCal(el))
    .map((el) => {
      const r = el.getBoundingClientRect();
      const s = getComputedStyle(el);
      return {
        tag: el.tagName.toLowerCase(),
        role: el.getAttribute("role"),
        slot: el.getAttribute("data-slot"),
        label: (el.getAttribute("aria-label") ?? el.textContent ?? "").trim().slice(0, 40),
        w: Math.round(r.width),
        h: Math.round(r.height),
        font: s.fontSize,
        radius: s.borderTopLeftRadius,
      };
    });
  const clipped = [...frame.querySelectorAll("*")]
    .filter((el) => visible(el) && !inCal(el) && !inScroller(el))
    .filter((el) => {
      const r = el.getBoundingClientRect();
      return r.right > fr.right + 1 || r.left < fr.left - 1;
    })
    .slice(0, 12)
    .map((el) => {
      const r = el.getBoundingClientRect();
      return {
        el: `${el.tagName.toLowerCase()}.${String(el.className).slice(0, 60)}`,
        text: (el.textContent ?? "").trim().slice(0, 40),
        overBy: Math.round(Math.max(r.right - fr.right, fr.left - r.left)),
      };
    });
  const truncated = [...frame.querySelectorAll("*")]
    .filter((el) => visible(el) && !inCal(el) && el.children.length === 0 && el.scrollWidth > el.clientWidth + 1)
    .filter((el) => getComputedStyle(el).overflowX !== "visible" || getComputedStyle(el).textOverflow === "ellipsis")
    .slice(0, 12)
    .map((el) => ({ text: (el.textContent ?? "").trim().slice(0, 60), scrollW: el.scrollWidth, clientW: el.clientWidth }));
  return { frame: { w: Math.round(fr.width), h: Math.round(fr.height) }, controls, clipped, truncated };
};

const docOverflow = () => {
  const d = document.documentElement;
  return { scrollWidth: d.scrollWidth, clientWidth: d.clientWidth, overflow: d.scrollWidth > d.clientWidth + 1 };
};

async function run(scheme, vp, motion = false) {
  const tag = `${scheme}-${vp.w}${motion ? "-motion" : ""}`;
  const browser = await chromium.launch();
  try {
    await sweep(browser, scheme, vp, tag, motion);
  } finally {
    await browser.close().catch(() => {});
  }
}

async function sweep(browser, scheme, vp, tag, motion) {
  const ctx = await browser.newContext({
    viewport: { width: vp.w, height: vp.h },
    deviceScaleFactor: vp.w < 500 ? 2 : 1,
    colorScheme: scheme,
    reducedMotion: motion ? "no-preference" : "reduce",
    permissions: ["clipboard-read", "clipboard-write"],
  });
  await ctx.addInitScript((s) => {
    try {
      localStorage.setItem("kloq-scheme", s);
    } catch {}
  }, scheme);
  const page = await ctx.newPage();
  page.setDefaultTimeout(8000);
  let errors = [];
  page.on("console", (m) => m.type() === "error" && errors.push(m.text().slice(0, 400)));
  page.on("pageerror", (e) => errors.push(`pageerror: ${e.message.slice(0, 400)}`));

  const open = async (url) => {
    errors = [];
    // the shared dev server stalls now and then; one retry rides out a stall without losing the combo
    await page
      .goto(`${BASE}${url}`, { waitUntil: "domcontentloaded", timeout: 90_000 })
      .catch(() => page.goto(`${BASE}${url}`, { waitUntil: "domcontentloaded", timeout: 120_000 }));
    await page.waitForLoadState("networkidle", { timeout: 60_000 }).catch(() => {});
    // the Next dev indicator floats over element screenshots
    await page.addStyleTag({ content: "nextjs-portal{display:none!important}" }).catch(() => {});
    await settle(page, 900);
    const dark = await page.evaluate(() => document.documentElement.classList.contains("dark"));
    if (dark !== (scheme === "dark")) await page.evaluate((d) => document.documentElement.classList.toggle("dark", d), scheme === "dark");
  };
  const save = async (name, target) => {
    const file = path.join(OUT, `${name}--${tag}.png`);
    try {
      if (target) {
        // a frame taller than the viewport would be shot with the sticky docs bars lying across it
        const box = await target.boundingBox();
        const tall = box && box.height > vp.h - 220;
        if (tall) {
          await page.setViewportSize({ width: vp.w, height: Math.ceil(box.height) + 320 });
          await target.evaluate((el) => el.scrollIntoView({ block: "center" }));
        } else await target.scrollIntoViewIfNeeded(); // a no-op when visible, so hover states survive
        await page.waitForTimeout(tall ? 350 : 150);
        await target.screenshot({ path: file });
        if (tall) await page.setViewportSize({ width: vp.w, height: vp.h });
      } else await page.screenshot({ path: file });
      metrics.shots++;
    } catch (e) {
      metrics.pages.push({ tag, shot: name, failed: String(e.message).slice(0, 200) });
    }
  };
  /** A step that may not be reachable at this width; record instead of abort. */
  const step = async (label, fn) => {
    try {
      await fn();
    } catch (e) {
      metrics.pages.push({ tag, step: label, failed: String(e.message).split("\n")[0].slice(0, 200) });
    }
  };

  // ── gallery ────────────────────────────────────────────────────────────
  if (wants("gallery")) {
    await open("/docs/examples");
    const cards = page.locator("ul > li:has(a[href^='/docs/examples/'])");
    // cards holding a live calendar (round 1: an inert <Kloq>; since round 2 the thumbnails are static)
    const mountedCount = () =>
      page.evaluate(
        () =>
          [...document.querySelectorAll("li a[href^='/docs/examples/']")].filter((a) =>
            a.closest("li").querySelector("[inert], [data-cal-canvas], [data-slot=timeline]"),
          ).length,
      );
    const atTop = await mountedCount();
    const urlBefore = page.url();
    await save("01-gallery-top", null);
    await page.screenshot({ path: path.join(OUT, `01-gallery-full--${tag}.png`), fullPage: true }).then(() => metrics.shots++);
    // walk the page so every LazyMount gets its turn, then look at what stayed mounted
    const height = await page.evaluate(() => document.documentElement.scrollHeight);
    let peak = atTop;
    for (let y = 0; y < height; y += vp.h * 0.8) {
      await page.evaluate((to) => window.scrollTo(0, to), y);
      await page.waitForTimeout(350);
      peak = Math.max(peak, await mountedCount());
    }
    await settle(page, 1200);
    const atBottom = await mountedCount();
    // a viewport as tall as the page puts every card on screen at once: the only way to see all 17 previews
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.setViewportSize({ width: vp.w, height: Math.min(height + 40, 12_000) });
    await settle(page, 2500);
    const mountedTall = await mountedCount();
    await page.screenshot({ path: path.join(OUT, `01-gallery-full-mounted--${tag}.png`), fullPage: true }).then(() => metrics.shots++);
    await page.setViewportSize({ width: vp.w, height: vp.h });
    await settle(page, 600);
    const urlAfter = page.url();
    const session = await page.evaluate(() => Object.keys(sessionStorage));
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(400);
    const first = cards.first();
    await step("gallery hover", async () => {
      await first.scrollIntoViewIfNeeded();
      await first.hover();
      await page.waitForTimeout(250);
      await save("01-gallery-card-hover", first);
    });
    await step("gallery focus", async () => {
      await first.locator("a").focus();
      await page.waitForTimeout(150);
      await save("01-gallery-card-focus", first);
    });
    const thumbCuts = await page.evaluate(() =>
      [...document.querySelectorAll("li a[href^='/docs/examples/']")].flatMap((a) => {
        const card = a.closest("li");
        const thumb = card.querySelector("[aria-hidden]");
        if (!thumb) return [];
        const t = thumb.getBoundingClientRect();
        return [...thumb.querySelectorAll("*")]
          .filter((el) => {
            const r = el.getBoundingClientRect();
            const cut = r.width > 0 && (r.right > t.right + 1 || r.left < t.left - 1);
            const clipped = el.children.length === 0 && el.scrollWidth > el.clientWidth + 1;
            return cut || clipped;
          })
          .map((el) => `${a.getAttribute("href").split("/").pop()}: ${(el.textContent || el.className).slice(0, 40)}`);
      }),
    );
    metrics.gallery.push({
      tag,
      cardWidth: await cards.first().evaluate((el) => Math.round(el.getBoundingClientRect().width)),
      thumbCuts,
      cards: await cards.count(),
      mountedAtTop: atTop,
      mountedPeak: peak,
      mountedAtBottom: atBottom,
      mountedTallViewport: mountedTall,
      urlBefore,
      urlAfter,
      urlMutated: urlBefore !== urlAfter,
      sessionStorageKeys: session,
      ...(await page.evaluate(docOverflow)),
      errors: [...new Set(errors)],
    });
  }

  // ── examples ───────────────────────────────────────────────────────────
  for (const slug of EXAMPLES) {
    if (!wants(slug)) continue;
    await open(`/docs/examples/${slug}`);
    const sel = `[data-example="${slug}"]`;
    const frame = page.locator(sel);
    const n = num(slug);
    // other fixers' edits can hot-reload the lazy chunk mid-run and put the Suspense fallback back up
    const shot = async (state) => {
      await inFrame("[data-kloq-root]").first().waitFor({ state: "attached", timeout: 30_000 }).catch(() => {});
      await save(`${n}-${slug}-${state}`, frame);
    };
    const view = (state) => save(`${n}-${slug}-${state}`, null);
    const inFrame = (s) => frame.locator(s);
    const firstEvent = () => inFrame("[data-cal-event]").first();
    // "Deep work" is the one seed that is neither a series nor all-day, so a drag commits without a scope prompt
    const draggable = () => inFrame("[data-cal-canvas] [data-cal-event][aria-label^='Deep work']").first();
    const drag = async (dy = 64) => {
      // a narrow frame shows one day; walk forward until the day that holds the seed
      for (let i = 0; i < 7 && (await draggable().count()) === 0; i++) {
        await frame.getByRole("button", { name: /^next/i }).first().click();
        await page.waitForTimeout(350);
      }
      const target = draggable();
      await target.scrollIntoViewIfNeeded();
      const box = await target.boundingBox();
      const x = box.x + box.width / 2;
      const y = box.y + box.height / 2;
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x, y + dy / 2, { steps: 5 });
      await page.mouse.move(x, y + dy, { steps: 5 });
      await page.mouse.up();
    };

    await frame.waitFor({ timeout: 30_000 }).catch(() => {});
    await frame.scrollIntoViewIfNeeded().catch(() => {});
    // the preview is a lazy chunk: under a busy dev server the Suspense fallback can outlive networkidle
    const mountedInTime = await inFrame("[data-kloq-root]")
      .first()
      .waitFor({ state: "attached", timeout: 45_000 })
      .then(() => true)
      .catch(() => false);
    if (!mountedInTime) metrics.pages.push({ tag, step: `${slug} mount`, failed: "preview still on its Suspense fallback after 45s" });
    await settle(page, 600);
    await shot("default");
    const probes = {};
    const inv = await page.evaluate(inventory, sel);
    const frameHeight = () => frame.evaluate((el) => Math.round(el.getBoundingClientRect().height));
    const tabHeights = { preview: await frameHeight() };
    await step(`${slug} source tab height`, async () => {
      await frame.getByRole("tab", { name: "index.tsx" }).click();
      await page.waitForTimeout(350);
      tabHeights.source = await frameHeight();
      await frame.getByRole("tab", { name: "Preview" }).click();
      await page.waitForTimeout(250);
    });
    const overflow = await page.evaluate(docOverflow);
    const urlAtDefault = page.url();

    const states = {
      "booking-page": async () => {
        await step("pick slot", async () => {
          // on a short viewport the grid starts below the fold; mouse coordinates must be on screen
          await inFrame("[data-cal-canvas]").evaluate((el) => el.scrollIntoView({ block: "center" }));
          await page.waitForTimeout(250);
          const pt = await page.evaluate((s) => {
            const f = document.querySelector(s);
            const canvas = f.querySelector("[data-cal-canvas]");
            const scroll = f.querySelector("[data-cal-scroll]").getBoundingClientRect();
            const c = canvas.getBoundingClientRect();
            const blocked = [...f.querySelectorAll("[data-cal-blocked],[data-kloq-unavailable]")].map((b) => b.getBoundingClientRect());
            for (let col = 2; col >= 0; col--) {
              const x = c.left + (c.width / 3) * (col + 0.5);
              for (let y = Math.max(c.top, scroll.top, 60) + 30; y < Math.min(c.bottom, scroll.bottom, innerHeight) - 60; y += 12) {
                const hit = blocked.some((b) => x >= b.left && x <= b.right && y + 44 >= b.top && y - 6 <= b.bottom);
                if (!hit) return { x, y };
              }
            }
            return null;
          }, sel);
          if (!pt) throw new Error("no free slot found");
          await page.mouse.click(pt.x, pt.y);
          await page.waitForTimeout(500);
          await inFrame("input[name=name]").waitFor({ timeout: 3000 });
          await shot("slot-picked");
          await frame.getByRole("button", { name: "Confirm" }).click();
          await page.waitForTimeout(300);
          await shot("form-invalid");
          probes.invalid = await frame.evaluate((el) => ({
            ariaInvalid: [...el.querySelectorAll("form input")].map((i) => i.getAttribute("aria-invalid")),
            errors: [...el.querySelectorAll("[data-slot=field-error]")].map((e) => e.textContent),
          }));
          await inFrame("input[name=name]").fill("Ada Lovelace");
          await inFrame("input[name=email]").fill("ada@example.com");
          await shot("form-filled");
          await inFrame("input[name=email]").focus();
          await shot("form-focus");
          await frame.getByRole("button", { name: "Confirm" }).click();
          await page.waitForTimeout(500);
          await shot("confirmed");
        });
        await step("source tab", async () => {
          await frame.getByRole("tab", { name: "index.tsx" }).click();
          await page.waitForTimeout(400);
          await shot("source-tab");
          await frame.getByRole("tab", { name: "Preview" }).click();
          await frame.getByRole("button", { name: "Restart preview" }).hover();
          await page.waitForTimeout(200);
          await save(`${n}-${slug}-statusbar-reset-hover`, frame.locator("[role=tablist]").locator("xpath=../.."));
        });
      },
      "team-schedule": async () => {
        await step("toggle calendar", async () => {
          await inFrame("[role=checkbox]").nth(1).click();
          await page.waitForTimeout(500);
          await shot("calendar-hidden");
        });
      },
      "room-booking": async () => {
        probes.timeline = await frame.evaluate((el) => {
          const h = (sel) => Math.round(el.querySelector(sel)?.getBoundingClientRect().height ?? 0);
          const w = (sel) => Math.round(el.querySelector(sel)?.getBoundingClientRect().width ?? 0);
          return { bar: h("[data-cal-event]"), row: h("[data-slot=timeline-row]"), gutter: w("[data-slot=resource-gutter]"), hint: h("[data-dm-hint]") };
        });
        await step("open event", async () => {
          await firstEvent().click();
          await page.waitForTimeout(600);
          await view("event-open");
          await page.keyboard.press("Escape");
          await page.waitForTimeout(300);
        });
        await step("design mode", async () => {
          await inFrame("[data-dm-hint] button").click();
          await page.waitForTimeout(900);
          await view("design-mode");
          await shot("design-mode-frame");
          probes.designMode = await page.evaluate(() => {
            const d = document.documentElement;
            return { overflow: d.scrollWidth > d.clientWidth + 1, panels: document.querySelectorAll("[data-dm-panel],[data-design-panel]").length };
          });
          await firstEvent().hover();
          await page.waitForTimeout(500);
          await view("design-mode-inspect");
          await inFrame("[data-dm-hint] button").click();
          await page.waitForTimeout(400);
        });
      },
      "shift-roster": async () => {
        probes.timeline = await frame.evaluate((el) => {
          const h = (sel) => Math.round(el.querySelector(sel)?.getBoundingClientRect().height ?? 0);
          const w = (sel) => Math.round(el.querySelector(sel)?.getBoundingClientRect().width ?? 0);
          return { bar: h("[data-cal-event]"), row: h("[data-slot=timeline-row]"), gutter: w("[data-slot=resource-gutter]"), hint: h("[data-dm-hint]") };
        });
        await step("open event", async () => {
          await firstEvent().click();
          await page.waitForTimeout(600);
          await view("event-open");
          await page.keyboard.press("Escape");
          await page.waitForTimeout(300);
        });
        await step("design mode", async () => {
          await inFrame("[data-dm-hint] button").click();
          await page.waitForTimeout(900);
          await view("design-mode");
          await shot("design-mode-frame");
          probes.designMode = await page.evaluate(() => {
            const d = document.documentElement;
            return { overflow: d.scrollWidth > d.clientWidth + 1, panels: document.querySelectorAll("[data-dm-panel],[data-design-panel]").length };
          });
          await firstEvent().hover();
          await page.waitForTimeout(500);
          await view("design-mode-inspect");
          await inFrame("[data-dm-hint] button").click();
          await page.waitForTimeout(400);
        });
      },
      "conference-agenda": async () => {
        // the details sheet is a modal portalled to <body>, so these are viewport shots
        const closeSheet = async () => {
          await page.getByRole("button", { name: "Close" }).click();
          await page.getByRole("dialog").waitFor({ state: "detached", timeout: 4000 });
          await page.waitForTimeout(150);
        };
        await step("session sheet (programme)", async () => {
          await firstEvent().click();
          await page.getByRole("dialog").waitFor({ timeout: 4000 });
          await page.waitForTimeout(500);
          await view("session-sheet");
          await closeSheet();
        });
        await step("timetable", async () => {
          await frame.getByRole("radio", { name: "Timetable" }).click();
          await page.waitForTimeout(600);
          await shot("timetable");
          await firstEvent().click();
          await page.getByRole("dialog").waitFor({ timeout: 4000 });
          await page.waitForTimeout(500);
          await view("timetable-session-sheet");
          await page.keyboard.press("Escape");
          const present = () => page.evaluate(() => Boolean(document.querySelector("[data-slot=sheet-popup]")));
          await page.waitForTimeout(60);
          const at60 = await present();
          await page.waitForTimeout(700);
          // with motion allowed the sheet must still be on its way out at 60ms; reduced motion removes it at once
          probes.sheetExit = { motion, presentAt60ms: at60, presentAt760ms: await present() };
        });
      },
      "app-shell": async () => {
        await step("month", async () => {
          await frame.getByRole("radio", { name: "Month", exact: true }).click();
          await page.waitForTimeout(600);
          await shot("month");
        });
        await step("nav hover", async () => {
          const inbox = frame.getByRole("button", { name: "Inbox" });
          if (!(await inbox.isVisible())) return; // the sidebar is hidden below `sm`
          await inbox.hover();
          await page.waitForTimeout(200);
          await shot("nav-hover");
        });
      },
      "server-sync": async () => {
        probes.sliderValueFont = await frame.evaluate((el) => {
          const value = el.querySelector("[data-slot=slider-value]");
          return value ? getComputedStyle(value).fontFamily.split(",")[0] : null;
        });
        await step("pending", async () => {
          await inFrame("[role=slider],input[type=range]").first().focus();
          await page.keyboard.press("End");
          await page.waitForTimeout(200);
          await drag(64);
          await page.waitForTimeout(250);
          await shot("pending");
          await page.waitForTimeout(2300);
          await shot("committed");
        });
        await step("rejected", async () => {
          await inFrame("[role=switch]").click();
          await page.waitForTimeout(200);
          await drag(-64);
          await page.waitForTimeout(250);
          await shot("reject-pending");
          await page.waitForTimeout(2600);
          await shot("rejected");
        });
      },
      "range-fetching": async () => {
        await step("page forward", async () => {
          const next = frame.getByRole("button", { name: /next/i }).first();
          await next.click();
          await page.waitForTimeout(120);
          await shot("fetching");
          await page.waitForTimeout(1500);
          await next.click();
          await page.waitForTimeout(1500);
          await shot("three-requests");
        });
      },
      "url-state": async () => {
        probes.url = { query: new URL(page.url()).search, shown: probes.view, history: await page.evaluate(() => history.length) };
        await step("navigate", async () => {
          await frame.getByRole("button", { name: /next/i }).first().click();
          await page.waitForTimeout(500);
          await shot("after-next");
          await frame.getByRole("button", { name: "Copy link" }).click();
          await page.waitForTimeout(200);
          await shot("copied");
          await page.goBack();
          await page.waitForTimeout(600);
          await shot("after-back");
          probes.afterBack = {
            query: new URL(page.url()).search,
            stillOnPage: new URL(page.url()).pathname.endsWith("/url-state"),
            shown: await frame.evaluate((el) => el.querySelector("header [data-slot=menu-trigger]")?.textContent.trim() ?? null),
          };
        });
      },
      "custom-persistence": async () => {
        await step("edit + tenant", async () => {
          await drag(64);
          await page.waitForTimeout(700);
          await shot("after-edit");
          await frame.getByRole("radio", { name: "globex" }).click();
          await page.waitForTimeout(700);
          await shot("tenant-globex");
          await frame.getByRole("button", { name: "Clear this tenant" }).hover();
          await page.waitForTimeout(200);
          await shot("clear-hover");
        });
      },
      "ics-import-export": async () => {
        await step("import", async () => {
          await frame.getByRole("button", { name: "Import sample feed" }).click();
          await page.waitForTimeout(700);
          await shot("imported");
          await shot("ics-shown");
          probes.imported = await frame.evaluate((el) => ({
            status: el.querySelector("[role=status].font-mono")?.textContent.slice(0, 120),
            eventsOnScreen: el.querySelectorAll("[data-cal-event]").length,
            gridHeight: Math.round(el.querySelector("[data-cal-scroll]")?.getBoundingClientRect().height ?? 0),
            exportLabel: [...el.querySelectorAll("button")].find((b) => /^Export visible/.test(b.textContent))?.textContent,
          }));
        });
        await step("export", async () => {
          const dl = page.waitForEvent("download", { timeout: 4000 }).catch(() => null);
          await frame.getByRole("button", { name: /^Export visible/ }).click();
          const file = await dl;
          await page.waitForTimeout(400);
          await shot("exported");
          probes.exported = {
            downloaded: file?.suggestedFilename() ?? null,
            status: await frame.evaluate((el) => el.querySelector("[role=status].font-mono")?.textContent.slice(0, 120)),
          };
        });
        await step("file label focus", async () => {
          await frame.getByRole("button", { name: "Open your own .ics" }).focus();
          await page.waitForTimeout(150);
          await shot("file-input-focus");
        });
      },
      "custom-event-block": async () => {
        await step("select block", async () => {
          await firstEvent().click();
          await page.waitForTimeout(600);
          await view("block-selected");
          await page.keyboard.press("Escape");
        });
      },
      "multi-timezone": async () => {
        await step("select open", async () => {
          await inFrame("[data-slot=select-trigger]").click();
          await page.waitForTimeout(400);
          await view("zone-select-open");
          await page.keyboard.press("Escape");
          await page.waitForTimeout(300);
        });
        await step("gutter off", async () => {
          await inFrame("[role=checkbox]").first().click();
          await inFrame("[role=checkbox]").nth(1).click();
          await page.waitForTimeout(400);
          await shot("gutter-one-zone");
        });
      },
      "linked-calendars": async () => {
        await step("pick a day", async () => {
          const month = inFrame("[data-kloq-root]").first();
          const box = await month.boundingBox();
          await page.mouse.click(box.x + box.width * 0.78, box.y + box.height * 0.82);
          await page.waitForTimeout(600);
          await shot("day-picked");
        });
      },
      "recurring-events": async () => {
        await step("second series", async () => {
          await frame.getByRole("radio", { name: "Sprint review" }).click();
          await page.waitForTimeout(400);
          await shot("series-selected");
        });
        await step("rrule builder", async () => {
          await inFrame("button[aria-label^='Recurrence']").click();
          await page.waitForTimeout(400);
          await view("rrule-builder-open");
          await page.keyboard.press("Escape");
        });
      },
      "commands-and-keys": async () => {
        await step("bindings", async () => {
          await frame.getByRole("button", { name: "Bindings" }).click();
          await page.waitForTimeout(300);
          await shot("bindings-open");
          await frame.getByRole("checkbox", { name: "⌘K from anywhere" }).click();
          await frame.getByRole("checkbox", { name: "⌘K from anywhere" }).focus();
          await page.waitForTimeout(150);
          await shot("global-checked-focus");
        });
        await step("palette", async () => {
          await inFrame("[data-cal-day-header]").first().click({ force: true }).catch(() => {});
          await page.keyboard.press("Meta+k");
          await page.waitForTimeout(600);
          await page.keyboard.type("focus");
          await page.waitForTimeout(400);
          await view("palette-open");
          await page.keyboard.press("Enter");
          await page.waitForTimeout(600);
          await shot("command-ran");
        });
      },
      "quick-add-planner": async () => {
        await step("typed", async () => {
          await frame.getByRole("button", { name: "Lunch with Sam friday 1pm at Dishoom" }).click();
          await page.waitForTimeout(400);
          await shot("typed");
          await page.keyboard.press("Enter");
          await page.waitForTimeout(700);
          await shot("added");
        });
        await step("long input", async () => {
          await inFrame("input[aria-label='Plan an event in plain English']").fill(
            "quarterly planning offsite with the whole platform team next friday 9am to 5pm at the Barbican",
          );
          await page.waitForTimeout(300);
          await shot("long-input");
          probes.mirror = await frame.evaluate((el) => {
            const input = el.querySelector("input[aria-label='Plan an event in plain English']");
            const mirror = input.closest("div.relative").querySelector("[aria-hidden]");
            const a = input.getBoundingClientRect();
            const b = mirror.getBoundingClientRect();
            const si = getComputedStyle(input);
            const sm = getComputedStyle(mirror);
            return {
              boxDelta: [a.left - b.left, a.top - b.top, a.width - b.width, a.height - b.height].map((n) => Math.round(n * 10) / 10),
              padding: [si.paddingLeft, sm.paddingLeft],
              font: [si.fontSize, sm.fontSize, si.lineHeight, sm.lineHeight],
              scrollLeft: [input.scrollLeft, mirror.scrollLeft],
            };
          });
        });
      },
    };
    probes.navTitle = await frame.evaluate((el) => {
      const own = el.querySelector("header span.tabular-nums.truncate");
      const stock = el.querySelector("header [data-slot=popover-trigger]");
      const t = own ?? stock;
      if (!t) return null;
      const s = getComputedStyle(t);
      return { kind: own ? "Nav" : "Kloq.Nav", text: t.textContent.trim(), font: s.fontFamily.split(",")[0], size: s.fontSize, weight: s.fontWeight };
    });
    probes.view = await frame.evaluate((el) => el.querySelector("header [data-slot=menu-trigger]")?.textContent.trim() ?? null);
    // a state that throws outside its own step must not take the rest of the combo with it
    await step(`${slug} states`, async () => states[slug]?.());

    metrics.pages.push({
      tag,
      slug,
      url: urlAtDefault,
      ...overflow,
      frame: inv?.frame,
      tabHeights,
      probes,
      clipped: inv?.clipped,
      truncated: inv?.truncated,
      controls: inv?.controls,
      errors: [...new Set(errors)],
    });
  }

  // ── inline demos on other pages ────────────────────────────────────────
  if (wants("constraints-demo")) {
    await open("/docs/constraints");
    const demo = page.locator("[data-doc-demo]").first();
    await step("constraints demo", async () => {
      await demo.waitFor({ timeout: 20_000 });
      await save("19-constraints-demo-default", demo);
      metrics.pages.push({ tag, slug: "constraints-demo", ...(await page.evaluate(docOverflow)), errors: [...new Set(errors)] });
    });
  }
  if (wants("quick-add-input-demo")) {
    await open("/docs/quick-add-input");
    const demo = page.locator("div.not-prose:has(input)").filter({ hasText: "QuickAddInput" }).first();
    await step("quick-add-input demo", async () => {
      await demo.waitFor({ timeout: 20_000 });
      await save("20-quick-add-input-demo-default", demo);
      await demo.getByRole("button", { name: "dinner @ Padella friday 7pm" }).click();
      await page.waitForTimeout(400);
      await save("20-quick-add-input-demo-typed", demo);
      await demo.locator("input").first().press("Enter");
      await page.waitForTimeout(400);
      await save("20-quick-add-input-demo-created", demo);
      await demo.getByRole("button", { name: "standup tomorrow 9:30am" }).hover();
      await page.waitForTimeout(200);
      await save("20-quick-add-input-demo-chip-hover", demo);
      metrics.pages.push({
        tag,
        slug: "quick-add-input-demo",
        ...(await page.evaluate(docOverflow)),
        errors: [...new Set(errors)],
      });
    });
  }

}

const combos = [
  ...SCHEMES.flatMap((s) => WIDTHS.map((vp) => ({ s, vp, motion: false }))),
  ...SCHEMES.flatMap((s) => WIDTHS.filter((vp) => MOTION.includes(`${s}-${vp.w}`)).map((vp) => ({ s, vp, motion: true }))),
].filter(
  ({ s, vp, motion }) => !COMBOS || COMBOS.includes(`${s}-${vp.w}${motion ? "-motion" : ""}`),
);
const queue = [...combos];
await Promise.all(
  Array.from({ length: Math.min(JOBS, queue.length) }, async () => {
    for (let c = queue.shift(); c; c = queue.shift()) {
      const name = `${c.s}-${c.vp.w}${c.motion ? "-motion" : ""}`;
      await run(c.s, c.vp, c.motion).catch((e) => metrics.pages.push({ tag: name, crashed: String(e.message).slice(0, 300) }));
      console.log(`done ${name}`);
    }
  }),
);

// partial runs (ONLY / COMBOS) merge into the same file, replacing only what they re-measured
const metricsFile = path.join(OUT, "_metrics.json");
const ran = new Set(combos.map(({ s, vp, motion }) => `${s}-${vp.w}${motion ? "-motion" : ""}`));
const prev = fs.existsSync(metricsFile) ? JSON.parse(fs.readFileSync(metricsFile, "utf8")) : { pages: [], gallery: [] };
const stale = (row) => ran.has(row.tag) && (!ONLY || ONLY.includes(row.slug ?? "gallery") || !row.slug);
const merged = {
  round: Number(ROUND),
  gallery: [...prev.gallery.filter((g) => !(ran.has(g.tag) && wants("gallery"))), ...metrics.gallery],
  pages: [...prev.pages.filter((r) => !stale(r)), ...metrics.pages],
};
merged.gallery.sort((a, b) => a.tag.localeCompare(b.tag));
merged.pages.sort((a, b) => a.tag.localeCompare(b.tag));
merged.shots = fs.readdirSync(OUT).filter((f) => f.endsWith(".png")).length;
fs.writeFileSync(metricsFile, JSON.stringify(merged, null, 1));
const failed = metrics.pages.filter((p) => p.failed || p.crashed);
console.log(`${metrics.shots} shots → ${OUT}`);
console.log(`${failed.length} unreachable steps`, failed.map((f) => `${f.tag} ${f.step ?? f.shot ?? "run"}: ${f.failed ?? f.crashed}`));
