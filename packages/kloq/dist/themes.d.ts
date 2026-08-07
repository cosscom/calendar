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
declare const THEME_STORAGE_KEY = "kloq-theme";
/** Pre-rename keys, read once so a rename doesn't reset anyone's theme. */
declare const LEGACY_THEME_STORAGE_KEY = "chrono-theme";
declare const LEGACY_SCHEME_STORAGE_KEY = "chrono-scheme";
declare const SCHEME_STORAGE_KEY = "kloq-scheme";
interface KloqTheme {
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
declare const THEMES: KloqTheme[];
declare function getTheme(): string;
/**
 * Applies a theme: stamps <html data-kloq-theme>, persists to localStorage,
 * and (motion permitting) wraps the swap in a ~200ms crossfade so the reveal
 * reads as one deliberate transition instead of a hard repaint.
 */
declare function setTheme(id: string): void;
type KloqScheme = "light" | "dark" | "system";
/** The stored preference, which may be "system". */
declare function getScheme(): KloqScheme;
/** What's actually on screen — "system" collapsed to light or dark. */
declare function resolveScheme(pref?: KloqScheme): "light" | "dark";
/**
 * Applies a scheme. Shares the theme crossfade so a light/dark flip and a
 * theme swap read as the same kind of transition. "system" clears the stored
 * preference and follows the OS from then on.
 */
declare function setScheme(pref: KloqScheme): void;
/** light ⇄ dark, resolving "system" to whatever it currently shows first. */
declare function toggleScheme(): "light" | "dark";
/**
 * Keeps "system" live: re-applies on OS changes, and does nothing once the
 * user has picked an explicit scheme. Returns an unsubscribe.
 */
declare function watchSystemScheme(): () => void;
/**
 * Pre-paint restore, inlined by layout.tsx. Kept here so it's reviewable.
 * Restores both axes before first paint — without the scheme half, a dark
 * preference flashes light on every load.
 */
declare const THEME_RESTORE_SCRIPT: string;

export { type KloqScheme, type KloqTheme, LEGACY_SCHEME_STORAGE_KEY, LEGACY_THEME_STORAGE_KEY, SCHEME_STORAGE_KEY, THEMES, THEME_RESTORE_SCRIPT, THEME_STORAGE_KEY, getScheme, getTheme, resolveScheme, setScheme, setTheme, toggleScheme, watchSystemScheme };
