/**
 * kloq themes — authored sets of coss token overrides.
 *
 * Each theme is a `[data-kloq-theme="<id>"]` block in globals.css that
 * re-points the coss custom properties (--background, --primary, --radius, …)
 * for BOTH light and dark schemes, so the existing light/dark toggle keeps
 * working inside any theme. This module is the metadata + apply/persist side;
 * the actual token values live in CSS.
 *
 * A tiny inline script in layout.tsx restores the persisted theme before
 * first paint, so there is never a flash of the default theme.
 */

export const THEME_STORAGE_KEY = "kloq-theme";
/** Pre-rename keys, read once so a rename doesn't reset anyone's theme. */
export const LEGACY_THEME_STORAGE_KEY = "chrono-theme";
export const LEGACY_SCHEME_STORAGE_KEY = "chrono-scheme";
export const SCHEME_STORAGE_KEY = "kloq-scheme";

export interface KloqTheme {
  id: string;
  name: string;
  /** representative colors for the picker chip: [background, primary, accent] */
  swatch: [string, string, string];
  /**
   * "coss" = authored against the coss token palette.
   * "editor" = a port of a well-known code-editor theme.
   */
  family: "coss" | "editor";
  /** the scheme the theme was originally designed in — the picker leads with it */
  origin?: "light" | "dark";
  /** upstream project, shown in the picker and credited in the README */
  credit?: string;
}

export const THEMES: KloqTheme[] = [
  { id: "coss", name: "Coss", family: "coss", swatch: ["#ffffff", "#262626", "#a3a3a3"] },
  { id: "midnight", name: "Midnight", family: "coss", swatch: ["#0a0f1e", "#6366f1", "#38bdf8"] },
  { id: "paper", name: "Paper", family: "coss", swatch: ["#f7f2e9", "#3f3428", "#b45309"] },
  { id: "forest", name: "Forest", family: "coss", swatch: ["#f4f7f4", "#166534", "#65a30d"] },
  { id: "ultraviolet", name: "Ultraviolet", family: "coss", swatch: ["#f5f1fe", "#7c3aed", "#d946ef"] },
  { id: "terminal", name: "Terminal", family: "coss", swatch: ["#0a0f0a", "#22c55e", "#86efac"] },
  { id: "rose", name: "Rosé", family: "coss", swatch: ["#fdf4f6", "#be185d", "#fb7185"] },

  /* ── editor ports ──────────────────────────────────────────────────────
     Each has a real upstream light *and* dark palette — no invented
     counterparts. Colours are the published palettes, mapped onto coss's
     semantic tokens; see styles/kloq.css for the mapping.            */
  { id: "dracula", name: "Dracula", family: "editor", origin: "dark",
    credit: "Dracula / Alucard", swatch: ["#282a36", "#bd93f9", "#ff79c6"] },
  { id: "nord", name: "Nord", family: "editor", origin: "dark",
    credit: "Nord", swatch: ["#2e3440", "#88c0d0", "#81a1c1"] },
  { id: "tokyo-night", name: "Tokyo Night", family: "editor", origin: "dark",
    credit: "Tokyo Night / Day", swatch: ["#1a1b26", "#7aa2f7", "#bb9af7"] },
  { id: "catppuccin", name: "Catppuccin", family: "editor", origin: "dark",
    credit: "Catppuccin Mocha / Latte", swatch: ["#1e1e2e", "#cba6f7", "#89b4fa"] },
  { id: "gruvbox", name: "Gruvbox", family: "editor", origin: "dark",
    credit: "Gruvbox", swatch: ["#282828", "#fabd2f", "#83a598"] },
  { id: "solarized", name: "Solarized", family: "editor", origin: "light",
    credit: "Solarized", swatch: ["#fdf6e3", "#268bd2", "#2aa198"] },
  { id: "one", name: "One", family: "editor", origin: "dark",
    credit: "One Dark / One Light", swatch: ["#282c34", "#61afef", "#c678dd"] },
];

export function getTheme(): string {
  if (typeof document === "undefined") return "coss";
  return document.documentElement.getAttribute("data-kloq-theme") ?? "coss";
}

/**
 * Applies a theme: stamps <html data-kloq-theme>, persists to localStorage,
 * and (motion permitting) wraps the swap in a ~200ms crossfade so the reveal
 * reads as one deliberate transition instead of a hard repaint.
 */
export function setTheme(id: string): void {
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
    /* storage unavailable — theme still applies for the session */
  }
}

/* ── colour scheme ────────────────────────────────────────────────────────
   Themes ship light *and* dark token blocks; this is the axis that picks
   between them. `.dark` on <html> is the coss convention, so a consumer who
   already drives that class can ignore all of this — we only touch the class
   once `setScheme` is called.
   ──────────────────────────────────────────────────────────────────────── */

export type KloqScheme = "light" | "dark" | "system";

const systemPrefersDark = () =>
  typeof matchMedia !== "undefined" &&
  matchMedia("(prefers-color-scheme: dark)").matches;

/** The stored preference, which may be "system". */
export function getScheme(): KloqScheme {
  if (typeof localStorage === "undefined") return "system";
  try {
    const s =
      localStorage.getItem(SCHEME_STORAGE_KEY) ??
      localStorage.getItem(LEGACY_SCHEME_STORAGE_KEY);
    return s === "light" || s === "dark" ? s : "system";
  } catch {
    return "system";
  }
}

/** What's actually on screen — "system" collapsed to light or dark. */
export function resolveScheme(pref: KloqScheme = getScheme()): "light" | "dark" {
  return pref === "system" ? (systemPrefersDark() ? "dark" : "light") : pref;
}

/**
 * Applies a scheme. Shares the theme crossfade so a light/dark flip and a
 * theme swap read as the same kind of transition. "system" clears the stored
 * preference and follows the OS from then on.
 */
export function setScheme(pref: KloqScheme): void {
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
    /* storage unavailable — scheme still applies for the session */
  }
}

/** light ⇄ dark, resolving "system" to whatever it currently shows first. */
export function toggleScheme(): "light" | "dark" {
  const next = resolveScheme() === "dark" ? "light" : "dark";
  setScheme(next);
  return next;
}

/**
 * Keeps "system" live: re-applies on OS changes, and does nothing once the
 * user has picked an explicit scheme. Returns an unsubscribe.
 */
export function watchSystemScheme(): () => void {
  const mq = matchMedia("(prefers-color-scheme: dark)");
  const onChange = () => {
    if (getScheme() === "system")
      document.documentElement.classList.toggle("dark", mq.matches);
  };
  mq.addEventListener("change", onChange);
  return () => mq.removeEventListener("change", onChange);
}

/**
 * Pre-paint restore, inlined by layout.tsx. Kept here so it's reviewable.
 * Restores both axes before first paint — without the scheme half, a dark
 * preference flashes light on every load.
 */
export const THEME_RESTORE_SCRIPT = `try{var d=document.documentElement;var g=function(k,l){return localStorage.getItem(k)||localStorage.getItem(l)};var t=g(${JSON.stringify(
  THEME_STORAGE_KEY,
)},${JSON.stringify(
  LEGACY_THEME_STORAGE_KEY,
)});if(t)d.setAttribute("data-kloq-theme",t);var s=g(${JSON.stringify(
  SCHEME_STORAGE_KEY,
)},${JSON.stringify(
  LEGACY_SCHEME_STORAGE_KEY,
)});var m=window.matchMedia("(prefers-color-scheme: dark)").matches;if(s==="dark"||(s!=="light"&&m))d.classList.add("dark")}catch(e){}`;
