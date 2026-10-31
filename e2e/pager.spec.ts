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

test.describe("calendar pager", () => {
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
      (window as unknown as { copies: Element[] }).copies = Array.from(row.querySelectorAll("[data-pager-scroll]"));
    });
    await swipe(page, 1);
    await page.waitForTimeout(400);
    const kept = await page.evaluate(() =>
      (window as unknown as { copies: Element[] }).copies.every((el) => el.isConnected),
    );
    expect(kept).toBe(true);
  });
});
