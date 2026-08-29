import { openSession } from "./harness.mjs";
const s = await openSession({ name: "probe" });
await s.page.screenshot({ path: "video/capture/probe-dark.png" });
const info = await s.page.evaluate(() => ({
  events: [...document.querySelectorAll("[data-cal-event]")].slice(0, 40).map((e) => ({
    id: e.getAttribute("data-cal-event"), label: e.getAttribute("aria-label"),
    r: e.getBoundingClientRect().toJSON(),
  })),
  crafts: [...new Set([...document.querySelectorAll("[data-craft]")].map((e) => e.getAttribute("data-craft")))],
  buttons: [...document.querySelectorAll("button")].map((b) => b.getAttribute("aria-label") || b.textContent.trim()).filter(Boolean).slice(0, 60),
}));
console.log(JSON.stringify(info, null, 1));
await s.page.context().browser().close();
