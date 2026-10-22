import { expect, test, type APIRequestContext, type Page } from "@playwright/test";

/**
 * The Zero-backed demo (`/demo/zero`): the same calendar, controlled by a
 * synced query, with every commit a Zero mutator pushed to Postgres.
 *
 * Needs the sync stack up — `npm run zero` (zero-cache) plus Postgres with
 * `wal_level=logical`, see ZERO.md. When zero-cache isn't listening the whole
 * file skips rather than failing, so the ordinary e2e run stays green.
 *
 * Non-recurring seeds only: dragging a series occurrence asks the scope
 * question first, which is recurrence.spec's territory.
 */

const MOD = process.platform === "darwin" ? "Meta" : "Control";
const CACHE = process.env.NEXT_PUBLIC_ZERO_CACHE_URL ?? "http://localhost:4848";
const DEEP = '[data-cal-event="seed-deep"]'; // Wed 10:00–11:30, single block
const LUNCH = '[data-cal-event="seed-lunch"]'; // Fri 12:00–13:00

async function zeroUp() {
  try {
    const res = await fetch(CACHE, { signal: AbortSignal.timeout(1500) });
    return res.ok;
  } catch {
    return false;
  }
}

/** What Postgres holds for one id, via the harness route. */
async function stored(request: APIRequestContext, id: string) {
  const res = await request.get(`/api/zero/events?id=${id}`);
  const body = (await res.json()) as { events: { start: string; title: string }[] };
  return body.events[0];
}

/** Empty the table, load the page, let the client seed it, wait for the seeds. */
async function ready(page: Page, request: APIRequestContext) {
  await request.delete("/api/zero/events");
  await page.addInitScript(() => localStorage.setItem("kloq-demo-onboarded", "1"));
  await page.goto("/demo/zero");
  await page.locator(DEEP).waitFor({ state: "visible", timeout: 20_000 });
  await expect(page.locator("[data-zero-status]")).toHaveAttribute("data-zero-status", "live");
}

/** Drag a block vertically by `minutes` with the engine's intent threshold respected. */
async function dragByMinutes(page: Page, selector: string, minutes: number) {
  const canvas = page.locator('[data-craft="intent-threshold"]').first();
  const box = (await canvas.boundingBox())!;
  const pxPerMin = box.height / (24 * 60);
  const block = page.locator(selector);
  const b = (await block.boundingBox())!;
  const x = b.x + b.width / 2;
  const y = b.y + Math.min(12, b.height / 2);
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, y + 8, { steps: 2 });
  await page.mouse.move(x, y + minutes * pxPerMin, { steps: 10 });
  await page.waitForTimeout(120);
  await page.mouse.up();
}

test.beforeAll(async () => {
  test.skip(!(await zeroUp()), `zero-cache is not listening at ${CACHE} — run \`npm run zero\``);
});

test.describe("zero sync", () => {
  test("an empty table is seeded once, through the mutator", async ({ page, request }) => {
    await ready(page, request);
    await expect
      .poll(async () => ((await (await request.get("/api/zero/events")).json()) as { count: number }).count)
      .toBe(12);
    // a second load must not seed again — the query comes back non-empty
    await page.reload();
    await page.locator(DEEP).waitFor({ state: "visible" });
    await page.waitForTimeout(1000);
    expect(((await (await request.get("/api/zero/events")).json()) as { count: number }).count).toBe(12);
  });

  test("a drag applies optimistically, lands in Postgres, and survives a reload", async ({ page, request }) => {
    await ready(page, request);
    const before = (await stored(request, "seed-deep"))!;
    const block = page.locator(DEEP);
    const y0 = (await block.boundingBox())!.y;

    await dragByMinutes(page, DEEP, 60);

    // optimistic: the block is in its new place next frame…
    await expect.poll(async () => (await block.boundingBox())!.y, { timeout: 2000 }).toBeGreaterThan(y0 + 20);
    // …and after the settle spring it stays there — a snap-back would be the
    // full hour (~60px), not sub-pixel easing
    await page.waitForTimeout(400);
    const y1 = (await block.boundingBox())!.y;
    await page.waitForTimeout(800);
    expect(Math.abs((await block.boundingBox())!.y - y1)).toBeLessThan(2);
    expect(y1).toBeGreaterThan(y0 + 20);
    await expect(block).toHaveAttribute("aria-label", /11(:00)? AM/);

    // durable: the upstream row changed
    await expect.poll(async () => (await stored(request, "seed-deep"))?.start, { timeout: 10_000 }).not.toBe(before.start);

    // and a cold page reads it back from the server
    await page.reload();
    await page.locator(DEEP).waitFor({ state: "visible" });
    await expect(page.locator(DEEP)).toHaveAttribute("aria-label", /11(:00)? AM/);
    expect(Math.abs((await page.locator(DEEP).boundingBox())!.y - y1)).toBeLessThan(2);
  });

  test("a change in one tab shows up in another without a reload", async ({ browser, request }) => {
    const a = await browser.newContext();
    const b = await browser.newContext();
    const pageA = await a.newPage();
    const pageB = await b.newPage();
    await ready(pageA, request);
    await pageB.addInitScript(() => localStorage.setItem("kloq-demo-onboarded", "1"));
    await pageB.goto("/demo/zero");
    await pageB.locator(DEEP).waitFor({ state: "visible" });
    await expect(pageB.locator("[data-zero-status]")).toHaveAttribute("data-zero-status", "live");
    const labelB = await pageB.locator(DEEP).getAttribute("aria-label");

    const t0 = Date.now();
    await dragByMinutes(pageA, DEEP, 60);
    await expect
      .poll(() => pageB.locator(DEEP).getAttribute("aria-label"), { timeout: 10_000 })
      .not.toBe(labelB);
    const ms = Date.now() - t0;
    test.info().annotations.push({ type: "cross-tab latency", description: `${ms} ms` });
    expect(ms).toBeLessThan(5000);
    await a.close();
    await b.close();
  });

  test("the server's refusal rolls the client back and plays the revert", async ({ page, request }) => {
    await ready(page, request);
    const block = page.locator(LUNCH);
    await block.click();
    await page.keyboard.press("Enter");
    const panel = page.getByRole("dialog", { name: /event details/i });
    await panel.waitFor({ state: "visible" });
    // "fail" is the one title the server mutator refuses; the client accepts it first
    await panel.getByLabel("Event title").fill("fail");
    await page.keyboard.press(`${MOD}+Enter`);

    await expect(page.getByText("Couldn't save")).toBeVisible({ timeout: 10_000 });
    await expect(block).toContainText("Lunch with Sam");
    expect((await stored(request, "seed-lunch"))?.title).toBe("Lunch with Sam");
  });
});
