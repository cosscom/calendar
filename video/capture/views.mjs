import { openSession, focusGrid, ev, center } from "./harness.mjs";
const s = await openSession({ name: "views" });
await focusGrid(s);
const c = await center(ev(s, "seed-design"));
await s.moveTo(c.x, c.y);
await s.page.mouse.click(c.x, c.y);
await s.advance(300);
await s.page.keyboard.press("Escape");
await s.advance(300);
await s.hold(0.5);
const seq = [["d", "Day"], ["3", "3 days"], ["w", "Week"], ["m", "Month"], ["y", "Year"], ["a", "Agenda"], ["w", "Week"]];
for (const [k, label] of seq) {
  await s.key(k, k, { hint: label });
  await s.hold(1.1);
}
await s.close();
