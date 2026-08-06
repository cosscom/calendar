/**
 * chrono themes — authored sets of coss token overrides.
 *
 * Each theme is a `[data-chrono-theme="<id>"]` block in globals.css that
 * re-points the coss custom properties (--background, --primary, --radius, …)
 * for BOTH light and dark schemes, so the existing light/dark toggle keeps
 * working inside any theme. This module is the metadata + apply/persist side;
 * the actual token values live in CSS.
 *
 * A tiny inline script in layout.tsx restores the persisted theme before
 * first paint, so there is never a flash of the default theme.
 */

export const THEME_STORAGE_KEY = "chrono-theme";

export interface ChronoTheme {
  id: string;
  name: string;
  /** representative colors for the picker chip: [background, primary, accent] */
  swatch: [string, string, string];
}

export const THEMES: ChronoTheme[] = [
  { id: "coss", name: "Coss", swatch: ["#ffffff", "#262626", "#a3a3a3"] },
  { id: "midnight", name: "Midnight", swatch: ["#0a0f1e", "#6366f1", "#38bdf8"] },
  { id: "paper", name: "Paper", swatch: ["#f7f2e9", "#3f3428", "#b45309"] },
  { id: "forest", name: "Forest", swatch: ["#f4f7f4", "#166534", "#65a30d"] },
  { id: "ultraviolet", name: "Ultraviolet", swatch: ["#f5f1fe", "#7c3aed", "#d946ef"] },
  { id: "terminal", name: "Terminal", swatch: ["#0a0f0a", "#22c55e", "#86efac"] },
  { id: "rose", name: "Rosé", swatch: ["#fdf4f6", "#be185d", "#fb7185"] },
];

export function getTheme(): string {
  if (typeof document === "undefined") return "coss";
  return document.documentElement.getAttribute("data-chrono-theme") ?? "coss";
}

/**
 * Applies a theme: stamps <html data-chrono-theme>, persists to localStorage,
 * and (motion permitting) wraps the swap in a ~200ms crossfade so the reveal
 * reads as one deliberate transition instead of a hard repaint.
 */
export function setTheme(id: string): void {
  const root = document.documentElement;
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;

  if (!reduced) {
    root.classList.add("chrono-theme-fading");
    window.setTimeout(() => root.classList.remove("chrono-theme-fading"), 260);
  }

  if (id === "coss") root.removeAttribute("data-chrono-theme");
  else root.setAttribute("data-chrono-theme", id);

  try {
    if (id === "coss") localStorage.removeItem(THEME_STORAGE_KEY);
    else localStorage.setItem(THEME_STORAGE_KEY, id);
  } catch {
    /* storage unavailable — theme still applies for the session */
  }
}

/** Pre-paint restore, inlined by layout.tsx. Kept here so it's reviewable. */
export const THEME_RESTORE_SCRIPT = `try{var t=localStorage.getItem(${JSON.stringify(
  THEME_STORAGE_KEY,
)});if(t)document.documentElement.setAttribute("data-chrono-theme",t)}catch(e){}`;
