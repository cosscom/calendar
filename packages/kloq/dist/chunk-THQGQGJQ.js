"use client";

// src/lib/themes.ts
var THEME_STORAGE_KEY = "kloq-theme";
var LEGACY_THEME_STORAGE_KEY = "chrono-theme";
var LEGACY_SCHEME_STORAGE_KEY = "chrono-scheme";
var SCHEME_STORAGE_KEY = "kloq-scheme";
var THEMES = [
  { id: "coss", name: "Coss", family: "coss", swatch: ["#ffffff", "#262626", "#a3a3a3"] },
  { id: "midnight", name: "Midnight", family: "coss", swatch: ["#0a0f1e", "#6366f1", "#38bdf8"] },
  { id: "paper", name: "Paper", family: "coss", swatch: ["#f7f2e9", "#3f3428", "#b45309"] },
  { id: "forest", name: "Forest", family: "coss", swatch: ["#f4f7f4", "#166534", "#65a30d"] },
  { id: "ultraviolet", name: "Ultraviolet", family: "coss", swatch: ["#f5f1fe", "#7c3aed", "#d946ef"] },
  { id: "terminal", name: "Terminal", family: "coss", swatch: ["#0a0f0a", "#22c55e", "#86efac"] },
  { id: "rose", name: "Ros\xE9", family: "coss", swatch: ["#fdf4f6", "#be185d", "#fb7185"] },
  /* ── editor ports ──────────────────────────────────────────────────────
     Each has a real upstream light *and* dark palette — no invented
     counterparts. Colours are the published palettes, mapped onto coss's
     semantic tokens; see styles/kloq.css for the mapping.            */
  {
    id: "dracula",
    name: "Dracula",
    family: "editor",
    origin: "dark",
    credit: "Dracula / Alucard",
    swatch: ["#282a36", "#bd93f9", "#ff79c6"]
  },
  {
    id: "nord",
    name: "Nord",
    family: "editor",
    origin: "dark",
    credit: "Nord",
    swatch: ["#2e3440", "#88c0d0", "#81a1c1"]
  },
  {
    id: "tokyo-night",
    name: "Tokyo Night",
    family: "editor",
    origin: "dark",
    credit: "Tokyo Night / Day",
    swatch: ["#1a1b26", "#7aa2f7", "#bb9af7"]
  },
  {
    id: "catppuccin",
    name: "Catppuccin",
    family: "editor",
    origin: "dark",
    credit: "Catppuccin Mocha / Latte",
    swatch: ["#1e1e2e", "#cba6f7", "#89b4fa"]
  },
  {
    id: "gruvbox",
    name: "Gruvbox",
    family: "editor",
    origin: "dark",
    credit: "Gruvbox",
    swatch: ["#282828", "#fabd2f", "#83a598"]
  },
  {
    id: "solarized",
    name: "Solarized",
    family: "editor",
    origin: "light",
    credit: "Solarized",
    swatch: ["#fdf6e3", "#268bd2", "#2aa198"]
  },
  {
    id: "one",
    name: "One",
    family: "editor",
    origin: "dark",
    credit: "One Dark / One Light",
    swatch: ["#282c34", "#61afef", "#c678dd"]
  }
];
function getTheme() {
  if (typeof document === "undefined") return "coss";
  return document.documentElement.getAttribute("data-kloq-theme") ?? "coss";
}
function setTheme(id) {
  const root = document.documentElement;
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (!reduced) {
    root.classList.add("kloq-theme-fading");
    window.setTimeout(() => root.classList.remove("kloq-theme-fading"), 260);
  }
  if (id === "coss") root.removeAttribute("data-kloq-theme");
  else root.setAttribute("data-kloq-theme", id);
  try {
    if (id === "coss") localStorage.removeItem(THEME_STORAGE_KEY);
    else localStorage.setItem(THEME_STORAGE_KEY, id);
  } catch {
  }
}
var systemPrefersDark = () => typeof matchMedia !== "undefined" && matchMedia("(prefers-color-scheme: dark)").matches;
function getScheme() {
  if (typeof localStorage === "undefined") return "system";
  try {
    const s = localStorage.getItem(SCHEME_STORAGE_KEY) ?? localStorage.getItem(LEGACY_SCHEME_STORAGE_KEY);
    return s === "light" || s === "dark" ? s : "system";
  } catch {
    return "system";
  }
}
function resolveScheme(pref = getScheme()) {
  return pref === "system" ? systemPrefersDark() ? "dark" : "light" : pref;
}
function setScheme(pref) {
  const root = document.documentElement;
  if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
    root.classList.add("kloq-theme-fading");
    window.setTimeout(() => root.classList.remove("kloq-theme-fading"), 260);
  }
  root.classList.toggle("dark", resolveScheme(pref) === "dark");
  try {
    if (pref === "system") localStorage.removeItem(SCHEME_STORAGE_KEY);
    else localStorage.setItem(SCHEME_STORAGE_KEY, pref);
  } catch {
  }
}
function toggleScheme() {
  const next = resolveScheme() === "dark" ? "light" : "dark";
  setScheme(next);
  return next;
}
function watchSystemScheme() {
  const mq = matchMedia("(prefers-color-scheme: dark)");
  const onChange = () => {
    if (getScheme() === "system")
      document.documentElement.classList.toggle("dark", mq.matches);
  };
  mq.addEventListener("change", onChange);
  return () => mq.removeEventListener("change", onChange);
}
var THEME_RESTORE_SCRIPT = `try{var d=document.documentElement;var g=function(k,l){return localStorage.getItem(k)||localStorage.getItem(l)};var t=g(${JSON.stringify(
  THEME_STORAGE_KEY
)},${JSON.stringify(
  LEGACY_THEME_STORAGE_KEY
)});if(t)d.setAttribute("data-kloq-theme",t);var s=g(${JSON.stringify(
  SCHEME_STORAGE_KEY
)},${JSON.stringify(
  LEGACY_SCHEME_STORAGE_KEY
)});var m=window.matchMedia("(prefers-color-scheme: dark)").matches;if(s==="dark"||(s!=="light"&&m))d.classList.add("dark")}catch(e){}`;

export {
  THEME_STORAGE_KEY,
  LEGACY_THEME_STORAGE_KEY,
  LEGACY_SCHEME_STORAGE_KEY,
  SCHEME_STORAGE_KEY,
  THEMES,
  getTheme,
  setTheme,
  getScheme,
  resolveScheme,
  setScheme,
  toggleScheme,
  watchSystemScheme,
  THEME_RESTORE_SCRIPT
};
//# sourceMappingURL=chunk-THQGQGJQ.js.map