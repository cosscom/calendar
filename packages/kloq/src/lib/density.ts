/**
 * density.ts — the two axes that decide how tall an hour is.
 *
 * Tier 4 item 23. `hourHeight` has been a config prop since Tier 1 item 3,
 * but it was a *build-time* decision: a host picked a number and that was the
 * calendar forever. Notion has both halves of the live control — "Zoom hours
 * in / out" (`⇧⌘.` / `⇧⌘,`) and "Default hour size" (`⇧⌘0`) — plus a density
 * setting that moves type and padding along with the geometry.
 *
 * Two axes, deliberately separate:
 *
 *  - **density** (`compact` | `comfortable`) is a *taste* setting. It picks a
 *    base hour height AND the event chip's type scale and padding, because
 *    changing one without the others produces a grid that is tall and empty
 *    or short and cramped. One control, three tokens.
 *  - **zoom** is a *momentary* setting on a fixed ladder, multiplying whatever
 *    base is in effect. It leaves type alone: zooming is about how much of the
 *    day you can see, not about how the text reads. (Scaling the font with the
 *    zoom is the obvious thing to try and it is wrong — at 3× the labels
 *    become billboards, and at 0.5× they become illegible, when what you
 *    actually wanted was more or less of the day.)
 *
 * Everything above `resolve*` is pure and has no idea a browser exists; the
 * storage + subscription layer at the bottom mirrors `lib/themes.ts`.
 */

/* ── density ──────────────────────────────────────────────────────────── */

export type KloqDensity = "compact" | "comfortable";

export const DENSITIES: readonly KloqDensity[] = ["compact", "comfortable"];

/** What a host gets with no opinion — the historical 64px grid. */
export const DEFAULT_DENSITY: KloqDensity = "comfortable";

export function isDensity(v: unknown): v is KloqDensity {
  return v === "compact" || v === "comfortable";
}

/**
 * The three things a density moves together.
 *
 * `hourHeight` is consumed by `createSettings` (it becomes real geometry the
 * drag engine measures against); the other two are written to the calendar
 * root as custom properties and picked up by `styles/kloq.css`, because the
 * event block's own padding and type are Tailwind classes on a component that
 * is not ours to edit — a token the stylesheet can override is the seam.
 */
export interface DensityTokens {
  /** px per hour before zoom */
  readonly hourHeight: number;
  /** event/chip label size in px */
  readonly fontSize: number;
  /** event/chip label leading, unitless */
  readonly lineHeight: number;
  /** vertical padding inside an event block, px */
  readonly paddingBlock: number;
  /** horizontal padding inside an event block, px (start/end) */
  readonly paddingInline: number;
  /** all-day chip row height, px */
  readonly chipHeight: number;
}

export const DENSITY_TOKENS: Record<KloqDensity, DensityTokens> = {
  comfortable: {
    hourHeight: 64,
    fontSize: 12,
    lineHeight: 1.25,
    paddingBlock: 3,
    paddingInline: 10,
    chipHeight: 22,
  },
  compact: {
    // 44px is the smallest hour that still fits a two-line chip at 11px
    // without the time label colliding with the title
    hourHeight: 44,
    fontSize: 11,
    lineHeight: 1.15,
    paddingBlock: 1,
    paddingInline: 7,
    chipHeight: 18,
  },
};

export function densityTokens(density: KloqDensity = DEFAULT_DENSITY): DensityTokens {
  return DENSITY_TOKENS[isDensity(density) ? density : DEFAULT_DENSITY];
}

/* ── zoom ─────────────────────────────────────────────────────────────── */

/**
 * The zoom ladder, as multipliers of the base hour height.
 *
 * A ladder rather than a continuous scale, for the same reason the drag snaps
 * to 15 minutes: a keyboard step has to land somewhere predictable, and
 * repeated `⇧⌘.` presses must be reversible by the same number of `⇧⌘,`
 * presses. A multiplicative `× 1.2` accumulates float error and never returns
 * to exactly 64; an index into a fixed table always does.
 *
 * Chosen so the comfortable base (64) produces whole pixels at every rung:
 * 32 40 48 56 **64** 80 96 112 128 160 192.
 */
export const ZOOM_STEPS: readonly number[] = [
  0.5, 0.625, 0.75, 0.875, 1, 1.25, 1.5, 1.75, 2, 2.5, 3,
];

/** The rung that means "no zoom" — what `⇧⌘0` resets to. */
export const ZOOM_DEFAULT = 4;

export const ZOOM_MIN = 0;
export const ZOOM_MAX = ZOOM_STEPS.length - 1;

/** A zoom level, coerced into the ladder. Junk (NaN, undefined) → default. */
export function clampZoom(level: number | undefined): number {
  if (level === undefined || !Number.isFinite(level)) return ZOOM_DEFAULT;
  return Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, Math.round(level)));
}

/** One rung in a direction. Saturates at the ends rather than wrapping. */
export function stepZoom(level: number, dir: 1 | -1): number {
  return clampZoom(clampZoom(level) + dir);
}

/** The multiplier at a rung. */
export function zoomFactor(level: number): number {
  return ZOOM_STEPS[clampZoom(level)];
}

/** Is this rung the default one? Drives the "reset" affordance's disabled state. */
export function isDefaultZoom(level: number): boolean {
  return clampZoom(level) === ZOOM_DEFAULT;
}

/** `"140%"` / `"100%"` — what a zoom readout says. */
export function zoomLabel(level: number): string {
  return `${Math.round(zoomFactor(level) * 100)}%`;
}

/* ── the two axes, resolved ───────────────────────────────────────────── */

export interface DensityState {
  readonly density: KloqDensity;
  /** index into `ZOOM_STEPS` */
  readonly zoom: number;
}

export const DEFAULT_DENSITY_STATE: DensityState = {
  density: DEFAULT_DENSITY,
  zoom: ZOOM_DEFAULT,
};

/** Bounds shared with `createSettings` so the two can never disagree. */
export const MIN_HOUR_HEIGHT = 8;
export const MAX_HOUR_HEIGHT = 480;

/**
 * The one function that turns "what the user picked" into "px per hour".
 *
 * A host's explicit `hourHeight` prop wins as the BASE — density then only
 * moves type and padding, and zoom multiplies the host's number rather than
 * ours. That ordering is the whole contract: passing `hourHeight={80}` must
 * not be silently overruled by a stored density, but `⇧⌘.` must still work on
 * top of it.
 */
export function resolveHourHeight(opts: {
  /** the host's explicit prop, if any */
  hourHeight?: number;
  density?: KloqDensity;
  zoom?: number;
}): number {
  const base =
    opts.hourHeight !== undefined && Number.isFinite(opts.hourHeight)
      ? opts.hourHeight
      : densityTokens(opts.density).hourHeight;
  const scaled = Math.round(base * zoomFactor(clampZoom(opts.zoom)));
  return Math.min(MAX_HOUR_HEIGHT, Math.max(MIN_HOUR_HEIGHT, scaled));
}

/**
 * The custom properties a calendar root carries for a given state.
 *
 * Returned as a plain object rather than written here so the caller can hand
 * it straight to React's `style` (no imperative DOM write, no effect, no
 * flash) — and so it is trivially testable.
 */
export function densityVars(
  state: DensityState = DEFAULT_DENSITY_STATE,
): Record<string, string> {
  const t = densityTokens(state.density);
  return {
    "--kloq-event-font-size": `${t.fontSize}px`,
    "--kloq-event-line-height": `${t.lineHeight}`,
    "--kloq-event-padding-block": `${t.paddingBlock}px`,
    "--kloq-event-padding-inline": `${t.paddingInline}px`,
    "--kloq-chip-height": `${t.chipHeight}px`,
  };
}

/* ── zoom-anchored scrolling ──────────────────────────────────────────────
   The pure half of the detail that decides whether zoom feels good: a
   scroller keeps its `scrollTop` in PIXELS across a content-height change, so
   doubling the hour height leaves 480px meaning 3:45am where it used to mean
   7:30am. Every zoom step throws you toward the top of the day.
   ────────────────────────────────────────────────────────────────────── */

export interface AnchoredScrollInput {
  /** minutes-from-midnight that must stay put */
  anchorMin: number;
  /** where in the viewport it must stay, px from the viewport's top edge */
  anchorOffset: number;
  /** the NEW scale — `settings.minutesToPx` after the change */
  minutesToPx: (min: number) => number;
  scrollHeight: number;
  clientHeight: number;
}

/**
 * The scroll position that keeps `anchorMin` under `anchorOffset`.
 *
 * One subtraction and a clamp — and the clamp is where it goes wrong. Zooming
 * out while parked at the end of the day leaves the ideal `scrollTop` past the
 * new maximum; an unclamped write is silently rejected by the scroller and the
 * anchor lands somewhere else entirely.
 */
export function anchoredScrollTop(o: AnchoredScrollInput): number {
  const target = o.minutesToPx(o.anchorMin) - o.anchorOffset;
  const max = Math.max(0, o.scrollHeight - o.clientHeight);
  return Math.min(max, Math.max(0, target));
}

/**
 * The minute that was under `anchorOffset` before the change, read on the
 * OLD scale. Split out so the round trip (`minuteUnderAnchor` →
 * `anchoredScrollTop`) can be tested as the identity it is meant to be.
 */
export function minuteUnderAnchor(o: {
  scrollTop: number;
  anchorOffset: number;
  hourHeight: number;
  dayStartMin: number;
}): number {
  return (o.scrollTop + o.anchorOffset) / (o.hourHeight / 60) + o.dayStartMin;
}

/* ── persistence ──────────────────────────────────────────────────────────
   Same shape as `lib/themes.ts`: a localStorage key per axis, every read and
   write wrapped so a blocked/absent storage degrades to session-only rather
   than throwing on first paint.
   ────────────────────────────────────────────────────────────────────── */

export const DENSITY_STORAGE_KEY = "kloq-density";
export const ZOOM_STORAGE_KEY = "kloq-zoom";
/** Stamped on `<html>` so `styles/kloq.css` can key off it pre-hydration. */
export const DENSITY_ATTRIBUTE = "data-kloq-density";

export function readStoredDensity(): DensityState {
  if (typeof localStorage === "undefined") return DEFAULT_DENSITY_STATE;
  try {
    const d = localStorage.getItem(DENSITY_STORAGE_KEY);
    const z = localStorage.getItem(ZOOM_STORAGE_KEY);
    return {
      density: isDensity(d) ? d : DEFAULT_DENSITY,
      zoom: clampZoom(z === null ? undefined : Number(z)),
    };
  } catch {
    return DEFAULT_DENSITY_STATE;
  }
}

/**
 * Persist both axes. A value that IS the default is removed rather than
 * written, so "I never touched this" and "I set it back" are the same stored
 * state and a future change to the default reaches everyone who never chose.
 */
export function writeStoredDensity(state: DensityState): void {
  try {
    if (state.density === DEFAULT_DENSITY)
      localStorage.removeItem(DENSITY_STORAGE_KEY);
    else localStorage.setItem(DENSITY_STORAGE_KEY, state.density);

    if (isDefaultZoom(state.zoom)) localStorage.removeItem(ZOOM_STORAGE_KEY);
    else localStorage.setItem(ZOOM_STORAGE_KEY, String(clampZoom(state.zoom)));
  } catch {
    /* storage unavailable — the setting still applies for the session */
  }
}

/**
 * Pre-paint restore, inlined next to `THEME_RESTORE_SCRIPT`.
 *
 * It restores only the CSS half — the density attribute on `<html>`, which is
 * what the type/padding tokens key off. The px-per-hour half is React state
 * that reaches the DOM as an inline custom property on the calendar root, so
 * an inline script cannot set it without being overwritten on hydration;
 * `useDensity` restores that in a layout effect, which is also pre-paint.
 */
export const DENSITY_RESTORE_SCRIPT = `try{var d=localStorage.getItem(${JSON.stringify(
  DENSITY_STORAGE_KEY,
)});if(d==="compact"||d==="comfortable")document.documentElement.setAttribute(${JSON.stringify(
  DENSITY_ATTRIBUTE,
)},d)}catch(e){}`;

/* ── the store ────────────────────────────────────────────────────────────
   A module-level store rather than React state, for the same reason the theme
   is one: the setting outlives any single `<Kloq>`, ⌘K and the keyboard layer
   both write to it from outside the tree, and `useSyncExternalStore` gives us
   an SSR-stable snapshot for free.
   ────────────────────────────────────────────────────────────────────── */

let current: DensityState = DEFAULT_DENSITY_STATE;
let hydrated = false;
const listeners = new Set<() => void>();

function emit() {
  for (const l of listeners) l();
}

/** The live state. Stable identity — safe as a `useSyncExternalStore` snapshot. */
export function getDensityState(): DensityState {
  return current;
}

/**
 * The snapshot the server (and the first client render) sees.
 *
 * Always the defaults, never storage: reading localStorage during render is
 * the classic hydration mismatch, and the server has no way to know what this
 * browser picked. `hydrateDensity()` closes the gap before paint.
 */
export function getServerDensityState(): DensityState {
  return DEFAULT_DENSITY_STATE;
}

export function subscribeDensity(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** Replace both axes at once. No-ops when nothing actually changed. */
export function setDensityState(next: Partial<DensityState>): DensityState {
  const merged: DensityState = {
    density: isDensity(next.density) ? next.density : current.density,
    zoom: next.zoom === undefined ? current.zoom : clampZoom(next.zoom),
  };
  if (merged.density === current.density && merged.zoom === current.zoom)
    return current;
  current = merged;
  writeStoredDensity(current);
  applyDensityAttribute(current.density);
  emit();
  return current;
}

export function setDensity(density: KloqDensity): DensityState {
  return setDensityState({ density });
}

export function setZoom(zoom: number): DensityState {
  return setDensityState({ zoom });
}

export function zoomBy(dir: 1 | -1): DensityState {
  return setDensityState({ zoom: stepZoom(current.zoom, dir) });
}

export function resetZoom(): DensityState {
  return setDensityState({ zoom: ZOOM_DEFAULT });
}

/** Mirror the density onto `<html>` so the stylesheet can see it. */
export function applyDensityAttribute(density: KloqDensity): void {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  if (density === DEFAULT_DENSITY) root.removeAttribute(DENSITY_ATTRIBUTE);
  else root.setAttribute(DENSITY_ATTRIBUTE, density);
}

/**
 * Adopt the persisted state. Idempotent, so every mounted `<Kloq>` can call
 * it in a layout effect and only the first one does any work.
 */
export function hydrateDensity(): DensityState {
  if (hydrated) return current;
  hydrated = true;
  const stored = readStoredDensity();
  if (stored.density !== current.density || stored.zoom !== current.zoom) {
    current = stored;
    applyDensityAttribute(current.density);
    emit();
  }
  return current;
}

/** Test seam — forget everything, including that we ever hydrated. */
export function resetDensityStore(): void {
  current = DEFAULT_DENSITY_STATE;
  hydrated = false;
  listeners.clear();
}
