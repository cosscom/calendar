import { expect, test, type Page } from "@playwright/test";

/** The day and week pager: what a swipe does, driven with real scrolling on the real snap points. */

async function ready(page: Page) {
  await page.addInitScript(() => {
    localStorage.setItem("kloq-demo-onboarded", "1");
  });
  await page.goto("/demo");
  await page.locator("[data-cal-event]").first().waitFor({ state: "visible" });
  await page.locator("[data-pager-root]").waitFor();
}

const firstDay = (page: Page) =>
  page.evaluate(() => document.querySelector("[data-kloq-live-page] [data-pager-strip]")?.textContent ?? "");

/** One swipe of `columns` day columns, until the pager has settled and the date has moved. */
async function swipe(page: Page, columns: number) {
  const before = await firstDay(page);
  await page.evaluate((columns) => {
    const row = document.querySelector<HTMLElement>("[data-pager-root] .group\\/pager")!;
    const width = row.querySelector("[data-pager-snap]")!.getBoundingClientRect().width;
    // what a trackpad's first event says; the scroll itself is the browser's, on the real snap points
    row.dispatchEvent(new WheelEvent("wheel", { deltaX: columns, bubbles: true }));
    row.scrollBy({ left: columns * width, behavior: "smooth" });
  }, columns);
  await expect.poll(() => firstDay(page)).not.toBe(before);
}

/** How far the row sits from the live page, in day columns; 0 once landed. */
const rowOffset = (page: Page) =>
  page.evaluate(() => {
    const row = document.querySelector<HTMLElement>("[data-pager-root] .group\\/pager")!;
    const live = row.querySelector<HTMLElement>("[data-kloq-live-page]")!;
    const width = row.querySelector("[data-pager-snap]")!.getBoundingClientRect().width;
    return { columns: (row.scrollLeft - live.offsetLeft) / width, paging: "paging" in row.dataset };
  });

/** The strip's scrollable width, in pages: WebKit rasterizes all of it as one image on leaving the view. */
const trackPages = (page: Page) =>
  page.evaluate(() => {
    const row = document.querySelector<HTMLElement>("[data-pager-root] .group\\/pager")!;
    return { scrollable: row.scrollWidth / row.clientWidth, track: row.firstElementChild!.clientWidth / row.clientWidth };
  });

test.describe("calendar pager at launch", () => {
  const launch = async (page: Page) => {
    await page.addInitScript(() => {
      localStorage.setItem("kloq-demo-onboarded", "1");
    });
    await page.goto("/demo", { waitUntil: "commit" });
    await page.locator("[data-pager-root]").waitFor({ state: "attached" });
  };

  test("the grid still opens at 7:30 once the pager has mounted around it", async ({ page }) => {
    await ready(page);
    // the pager switches on a render after the grid, and used to remount the scroller at midnight
    const opened = () =>
      page.evaluate(() => {
        const scroller = document.querySelector<HTMLElement>("[data-cal-scroll]")!;
        const hour = parseFloat(getComputedStyle(scroller).getPropertyValue("--kloq-hour-height"));
        return scroller.scrollTop / hour;
      });
    await expect.poll(opened).toBe(7.5);
  });

  test("a window that's sized during startup stays on today", async ({ page }) => {
    await page.setViewportSize({ width: 1100, height: 800 });
    await launch(page);
    await page.locator("[data-cal-event]").first().waitFor({ state: "visible" });
    await page.waitForTimeout(600);
    const today = await firstDay(page);

    for (const [from, delay] of [[120, 0], [120, 150], [120, 400], [300, 150], [300, 400], [1600, 400]] as const) {
      await page.evaluate(() => localStorage.clear());
      await page.setViewportSize({ width: from, height: 800 });
      await launch(page);
      await page.waitForTimeout(delay);
      await page.setViewportSize({ width: 1100, height: 800 });
      await page.waitForTimeout(1000);
      expect(await firstDay(page), `from ${from}px after ${delay}ms`).toBe(today);
      expect((await rowOffset(page)).columns).toBe(0);
    }
  });
});

for (const [width, height] of [[1512, 949], [2200, 1400]] as const) {
  test.describe(`fast flicks at ${width}x${height}`, () => {
    test.use({ viewport: { width, height } });

    test("chained flicks never leave the pages, never reach the track's end, and land on a day", async ({ page }) => {
      await ready(page);
      const before = await firstDay(page);
      const seen = await page.evaluate(async () => {
        const row = document.querySelector<HTMLElement>("[data-pager-root] .group\\/pager")!;
        const column = row.querySelector("[data-pager-snap]")!.getBoundingClientRect().width;
        const end = row.scrollWidth - row.clientWidth;
        const frame = () => new Promise(requestAnimationFrame);
        const out = { uncovered: 0, atEnd: 0, frames: 0 };
        for (let i = 0; i < 180; i++) {
          // momentum-like: a burst of wheel-driven scroll that decays, then the next flick on top of it
          const speed = 90 * Math.pow(0.9, i % 30);
          row.dispatchEvent(new WheelEvent("wheel", { deltaX: speed, bubbles: true }));
          row.scrollBy({ left: speed * (column / 100), behavior: "instant" });
          await frame();
          const box = row.getBoundingClientRect();
          const pages = Array.from(row.querySelectorAll<HTMLElement>("[data-kloq-live-page],[data-pager-copy],[data-pager-blank]")).map((p) => p.getBoundingClientRect());
          for (let x = box.left + 80; x < box.right; x += box.width / 8) {
            if (!pages.some((p) => p.left <= x && p.right > x)) out.uncovered++;
          }
          if (row.scrollLeft <= 0 || row.scrollLeft >= end - 1) out.atEnd++;
          out.frames++;
        }
        return out;
      });
      expect(seen.uncovered).toBe(0);
      expect(seen.atEnd).toBe(0);
      await expect.poll(() => rowOffset(page)).toEqual({ columns: 0, paging: false });
      expect(await firstDay(page)).not.toBe(before);
      expect((await trackPages(page)).scrollable).toBeLessThanOrEqual(9.5);
    });

    test("a page crossed mid-flick is a real copy, with its day lines", async ({ page }) => {
      await ready(page);
      const near = await page.evaluate(async () => {
        const row = document.querySelector<HTMLElement>("[data-pager-root] .group\\/pager")!;
        const column = row.querySelector("[data-pager-snap]")!.getBoundingClientRect().width;
        const columns = document.querySelectorAll("[data-kloq-live-page] [data-cal-canvas] [role=list]").length;
        row.dispatchEvent(new WheelEvent("wheel", { deltaX: 40, bubbles: true }));
        row.scrollBy({ left: 2.5 * columns * column, behavior: "instant" });
        await new Promise((resolve) => setTimeout(resolve, 60));
        const box = row.getBoundingClientRect();
        const visible = (p: Element) => {
          const r = p.getBoundingClientRect();
          return r.right > box.left + 100 && r.left < box.right;
        };
        return {
          copies: Array.from(row.querySelectorAll("[data-pager-copy]")).filter(visible).length,
          blanks: Array.from(row.querySelectorAll("[data-pager-blank]")).filter(visible).length,
          dayLines: row.querySelector("[data-pager-blank] .cal-hour-lines")?.childElementCount ?? 0,
        };
      });
      expect(near.copies).toBe(2);
      expect(near.dayLines).toBeGreaterThan(0);
    });

    test("pages tile: nothing of one is drawn under the next, and no overlay covers the scrollbar strip", async ({ page }) => {
      await ready(page);
      const clips = await page.evaluate(() => {
        const row = document.querySelector<HTMLElement>("[data-pager-root] .group\\/pager")!;
        const strip = row.querySelector("[data-kloq-live-page] [data-pager-strip]")!;
        return {
          live: getComputedStyle(row.querySelector("[data-kloq-live-page]")!).clipPath,
          copy: getComputedStyle(row.querySelector("[data-pager-copy]")!).clipPath,
          overlay: getComputedStyle(strip, "::after").content,
        };
      });
      expect(clips.live).toContain("inset");
      expect(clips.copy).toContain("inset");
      expect(clips.overlay).toBe("none");
    });
  });
}

test.describe("calendar pager", () => {
  test("the track stays nine pages wide through many landings, each by one day", async ({ page }) => {
    test.setTimeout(150_000);
    await ready(page);
    const seen = [await firstDay(page)];
    // far enough both ways to go back to the middle several times
    for (const days of [...Array(24).fill(1), ...Array(24).fill(-1)]) {
      await swipe(page, days);
      await page.waitForTimeout(200);
      expect(await rowOffset(page)).toEqual({ columns: 0, paging: false });
      const { scrollable, track } = await trackPages(page);
      expect(track).toBeLessThanOrEqual(9.5);
      expect(scrollable).toBeLessThanOrEqual(9.5);
      seen.push(await firstDay(page));
    }
    expect(new Set(seen.slice(0, 25)).size).toBe(25);
    expect(seen.at(-1)).toBe(seen[0]);
  });

  test("many whole-page swipes keep landing, in a window twice as wide", async ({ page }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width: 2200, height: 1200 });
    await ready(page);
    const columns = await page.evaluate(
      () => document.querySelectorAll("[data-kloq-live-page] [data-cal-canvas] [role=list]").length,
    );
    const seen = new Set([await firstDay(page)]);
    for (let i = 0; i < 12; i++) {
      await swipe(page, columns);
      await page.waitForTimeout(200);
      expect(await rowOffset(page)).toEqual({ columns: 0, paging: false });
      seen.add(await firstDay(page));
    }
    expect(seen.size).toBe(13);
    expect((await trackPages(page)).scrollable).toBeLessThanOrEqual(9.5);
  });

  test("the days stay under their headers after going back to the middle", async ({ page }) => {
    test.setTimeout(90_000);
    await ready(page);
    for (let i = 0; i < 20; i++) {
      await swipe(page, 1);
      await page.waitForTimeout(150);
    }
    const gap = await page.evaluate(() => {
      const live = document.querySelector("[data-kloq-live-page]")!;
      const strip = live.querySelector("[data-pager-strip]")!.getBoundingClientRect();
      const canvas = live.querySelector("[data-cal-canvas]")!.getBoundingClientRect();
      const pager = document.querySelector("[data-pager-root]")!.getBoundingClientRect();
      return { strip: strip.left - pager.left, canvas: canvas.right - (strip.left + strip.width) };
    });
    expect(Math.abs(gap.strip)).toBeLessThan(2);
    expect(Math.abs(gap.canvas)).toBeLessThan(2);
  });

  test("each swipe moves one day and stays there", async ({ page }) => {
    await ready(page);
    const seen = [await firstDay(page)];
    for (let i = 0; i < 4; i++) {
      await swipe(page, 1);
      await page.waitForTimeout(400);
      const landed = await firstDay(page);
      expect(seen).not.toContain(landed);
      seen.push(landed);
      expect(await rowOffset(page)).toEqual({ columns: 0, paging: false });
    }
    // nothing carries on by itself after the last landing
    await page.waitForTimeout(800);
    expect(await firstDay(page)).toBe(seen.at(-1));
  });

  test("a whole-page swipe lands on that page", async ({ page }) => {
    await ready(page);
    const columns = await page.evaluate(
      () => document.querySelectorAll("[data-kloq-live-page] [data-cal-canvas] [role=list]").length,
    );
    await swipe(page, columns);
    await page.waitForTimeout(400);
    expect(await rowOffset(page)).toEqual({ columns: 0, paging: false });
  });

  test("a real wheel swipe lands", async ({ page }) => {
    await ready(page);
    const before = await firstDay(page);
    // the scroller, not the canvas: the grid opens at 7:30, so the canvas's own top is above the screen
    const box = (await page.locator("[data-kloq-live-page] [data-cal-scroll]").boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + 100);
    await page.mouse.wheel(box.width / 3, 0);
    await expect.poll(() => firstDay(page)).not.toBe(before);
    await expect.poll(() => rowOffset(page)).toEqual({ columns: 0, paging: false });
    // the date stays where the row is: it isn't pulled back a day after landing
    const landed = await firstDay(page);
    await page.waitForTimeout(800);
    expect(await firstDay(page)).toBe(landed);
    expect(await rowOffset(page)).toEqual({ columns: 0, paging: false });
  });

  test("the gutter and the copies stay with the live page's scroll", async ({ page }) => {
    await ready(page);
    const scrolled = await page.evaluate(async () => {
      const root = document.querySelector<HTMLElement>("[data-pager-root]")!;
      const row = root.querySelector<HTMLElement>(".group\\/pager")!;
      const live = root.querySelector<HTMLElement>("[data-cal-scroll]")!;
      const gutter = root.querySelector<HTMLElement>(":scope > [aria-hidden] [data-pager-scroll]")!;
      const copy = row.querySelector<HTMLElement>("[data-pager-scroll]")!;
      const frame = () => new Promise(requestAnimationFrame);
      live.scrollTop = 200;
      await frame();
      await frame();
      const whileStill = { live: live.scrollTop, gutter: gutter.scrollTop };
      live.scrollTop = 300;
      await frame();
      await frame();
      row.dispatchEvent(new WheelEvent("wheel", { deltaX: 40, bubbles: true }));
      row.scrollLeft += row.querySelector("[data-pager-snap]")!.getBoundingClientRect().width;
      await frame();
      await frame();
      return { whileStill, atPaging: { live: live.scrollTop, copy: copy.scrollTop } };
    });
    expect(scrolled.whileStill.gutter).toBe(scrolled.whileStill.live);
    expect(scrolled.atPaging.copy).toBe(scrolled.atPaging.live);
  });

  test("a landing keeps the neighbour pages' elements", async ({ page }) => {
    await ready(page);
    await page.evaluate(() => {
      const row = document.querySelector<HTMLElement>("[data-pager-root] .group\\/pager")!;
      // previous and next come first; placeholders past the track's end come and go
      (window as unknown as { copies: Element[] }).copies = Array.from(row.querySelectorAll("[data-pager-scroll]")).slice(0, 2);
    });
    await swipe(page, 1);
    await page.waitForTimeout(400);
    const kept = await page.evaluate(() =>
      (window as unknown as { copies: Element[] }).copies.every((el) => el.isConnected),
    );
    expect(kept).toBe(true);
  });
});
