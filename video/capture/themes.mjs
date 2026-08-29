import { openSession, focusGrid } from "./harness.mjs";
const THEMES = ["coss", "midnight", "paper", "forest", "ultraviolet", "terminal", "rose", "dracula", "nord", "tokyo-night", "catppuccin", "gruvbox", "solarized", "one", "calcom", "graphite", "ember", "geist", "ivory"];
const ORIGIN = { paper: "light", forest: "light", ultraviolet: "light", rose: "light", solarized: "light", coss: "light", calcom: "light", ivory: "light" };
const s = await openSession({ name: "themes", theme: "midnight", scheme: "dark" });
await focusGrid(s);
const g = await s.grid();
await s.moveTo(g.at(6, 19).x, g.at(6, 19).y);
await s.hold(0.4);
const apply = (id, dark) => s.page.evaluate(([id, dark]) => {
  const root = document.documentElement;
  root.classList.add("kloq-theme-fading");
  setTimeout(() => root.classList.remove("kloq-theme-fading"), 260);
  if (id === "coss") root.removeAttribute("data-kloq-theme"); else root.setAttribute("data-kloq-theme", id);
  root.classList.toggle("dark", dark);
}, [id, dark]);
const states = [];
for (const t of THEMES) states.push([t, (ORIGIN[t] ?? "dark") === "dark"]);
for (const t of THEMES) states.push([t, (ORIGIN[t] ?? "dark") !== "dark"]);
for (const [t, dark] of states) {
  s.mark(`${t} · ${dark ? "dark" : "light"}`, { theme: t, dark });
  await apply(t, dark);
  await s.hold(0.25);
}
await s.close();
