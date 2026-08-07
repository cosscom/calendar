/**
 * responsive.ts — a narrow calendar shows a day, and says so.
 *
 * Tier 4 item 22's third bullet. A seven-column week squeezed into 360px is
 * unusable: a column is ~43px, an event title is one word, and the drag
 * engine's day-column hit targets are narrower than a fingertip. So the
 * collapse is **not optional** — it happens, and a host opts OUT with
 * `responsive={false}` rather than in.
 *
 * ## Forcing it without lying about a controlled prop
 *
 * `view` is genuinely controlled (Tier 1b): the prop is authoritative and
 * `onViewChange` reports out. A forced collapse that just rendered something
 * else would break that — the host's switcher would highlight "Week" over a
 * day grid, and no state anywhere would say why.
 *
 * The fix is to stop treating "the view" as one value. There are two:
 *
 *  - **intent** — what the consumer asked for. Never overwritten here.
 *  - **effective** — what is actually rendered, derived from intent + width.
 *
 * `effectiveView` is a pure function of both, so rendering is correct even
 * for a host that ignores every callback we fire. On top of that, the
 * collapse is *reported* through `onViewChange` so a controlled host can
 * follow along, and the pre-collapse intent is remembered and requested back
 * when the box widens — a host that echoes our report into its own state is
 * therefore never stranded in day view.
 *
 * Everything that reads "the current view" — `resolveView`, `stepAnchor`,
 * `stepLabel`, the switcher's active state — must read the EFFECTIVE view, or
 * `›` steps by a week while showing a day.
 *
 * ## Why the width comes from a ResizeObserver, not a media query
 *
 * This is an embeddable component and the viewport is not its size. A 400px
 * `<Kloq>` in a desktop sidebar is narrow; a media query calls it wide and a
 * container query in CSS cannot reach the JS that resolves the view. So the
 * measurement is a `ResizeObserver` on the calendar root — see
 * `calendar/use-responsive.ts`.
 *
 * SSR has no width. `effectiveView` treats an unmeasured box (0) as "no
 * opinion" and renders the intent, so the server and the first client render
 * agree and the collapse lands on the first measured frame. Guessing a width
 * during SSR would be a hydration mismatch by construction.
 *
 * This file is the pure half — the decision, with no DOM and no React.
 */

import { MIN_N_DAY_VIEW, viewKind, type KloqView } from "./calendar-types";

/**
 * The width below which a time grid stops being a time grid: **640px**.
 *
 * Three reasons it is this number and not another:
 *
 *  - after the 56px hour gutter, a 7-column week crosses ~83px per column
 *    here — the width at which a 30-minute block can no longer fit a time and
 *    a title on one line, which is the point at which the grid stops carrying
 *    information a list wouldn't carry better
 *  - a day column narrower than that is also narrower than the ~9mm comfort
 *    target for a fingertip *plus* the drag engine's day-resolution step, so
 *    below it a touch move-drag lands in the wrong column more often than not
 *  - it is Tailwind's `sm` breakpoint, so a host's own layout usually changes
 *    at the same place and the two don't fight
 */
export const NARROW_BREAKPOINT = 640;

/** Views that already work at any width. */
export const NARROW_SAFE_VIEWS: readonly KloqView[] = ["day", "agenda"];

export interface ResponsiveConfig {
  /** Component width (px) below which the view collapses. Default 640. */
  breakpoint?: number;
  /** What to collapse to. Default `"day"`; `"agenda"` is the other sane pick. */
  collapseTo?: KloqView;
}

/**
 * `<Kloq responsive>`. **On by default** — pass `false` to take full
 * responsibility for narrow layouts yourself, or an object to retune it.
 */
export type ResponsiveSetting = boolean | ResponsiveConfig | undefined;

export interface ResolvedResponsive {
  readonly enabled: boolean;
  readonly breakpoint: number;
  readonly collapseTo: KloqView;
}

/** The defaults: collapse to the day view under 640px. */
export const RESPONSIVE_DEFAULT: ResolvedResponsive = {
  enabled: true,
  breakpoint: NARROW_BREAKPOINT,
  collapseTo: "day",
};

/** `responsive={false}` — the component never overrides the view. */
export const RESPONSIVE_OFF: ResolvedResponsive = {
  ...RESPONSIVE_DEFAULT,
  enabled: false,
};

export function resolveResponsive(
  setting: ResponsiveSetting,
): ResolvedResponsive {
  if (setting === false) return RESPONSIVE_OFF;
  if (setting === undefined || setting === true) return RESPONSIVE_DEFAULT;
  const bp = Number.isFinite(setting.breakpoint)
    ? Math.max(1, setting.breakpoint as number)
    : NARROW_BREAKPOINT;
  return {
    enabled: true,
    breakpoint: bp,
    collapseTo: isNarrowSafe(setting.collapseTo) ? setting.collapseTo! : "day",
  };
}

/**
 * Does this view already read well in a narrow box?
 *
 * A single day column and the agenda list do; everything else (week, n-day,
 * month) puts seven columns side by side. `1` as a number is the day view
 * spelled differently and `resolveView` clamps it there, so it counts too.
 */
export function isNarrowSafe(view: KloqView | undefined): boolean {
  if (view === undefined) return false;
  if (typeof view === "number") return view < MIN_N_DAY_VIEW;
  return NARROW_SAFE_VIEWS.includes(view);
}

/** Kinds that mean "many columns at once" — what narrow can't hold. */
export function isMultiColumn(view: KloqView): boolean {
  const kind = viewKind(view);
  // "year" belongs here too — twelve mini-months are the most column-hungry
  // surface there is. Omitting it let the Year button stay enabled on a
  // narrow calendar and then silently collapse to day.
  return (
    kind === "week" || kind === "days" || kind === "month" || kind === "year"
  );
}

/** Is this box narrow enough that touch-sized chrome is warranted? */
export function isNarrow(width: number, cfg: ResolvedResponsive): boolean {
  return Number.isFinite(width) && width > 0 && width < cfg.breakpoint;
}

export interface EffectiveView {
  /** what the consumer asked for — never rewritten by this module */
  readonly intent: KloqView;
  /** what is actually rendered, and what navigation must step by */
  readonly effective: KloqView;
  /** true when the two differ because the box is narrow */
  readonly collapsed: boolean;
}

/**
 * Resolve intent + width into the view that renders.
 *
 * A pure function of its inputs, deliberately: rendering must be right for a
 * host that ignores `onViewChange` entirely, and it must give the same answer
 * every render rather than depending on the order callbacks happened to fire.
 *
 * An unmeasured box (0, NaN — SSR, a `display: none` tab panel, the frame
 * before the first `ResizeObserver` callback) is "no opinion", not "narrow".
 * Collapsing on it would flip the view of a calendar inside a closed panel
 * and make the server disagree with the client on every render.
 */
export function effectiveView(
  width: number,
  intent: KloqView,
  cfg: ResolvedResponsive,
): EffectiveView {
  const same = { intent, effective: intent, collapsed: false } as const;
  if (!cfg.enabled) return same;
  if (!Number.isFinite(width) || width <= 0) return same;
  if (width >= cfg.breakpoint) return same;
  if (isNarrowSafe(intent)) return same;
  return { intent, effective: cfg.collapseTo, collapsed: true };
}

/**
 * The view to hand back to the consumer when the box widens again.
 *
 * `null` for "nothing to restore". Only ever the view WE collapsed away from,
 * and only while the consumer's intent is still the one we collapsed *to* —
 * i.e. only when they took our report and adopted it. If they ignored the
 * report (intent is still `"week"`) there is nothing to hand back:
 * `effectiveView` already returns them to a week the moment the box is wide.
 * And if they picked something else while narrow, that wins — yanking them
 * back to Week when a sidebar reopens is the silent-override problem again,
 * just delayed by a resize.
 */
export function restoreIntent(
  width: number,
  intent: KloqView,
  collapsedFrom: KloqView | null,
  collapsedTo: KloqView | null,
  cfg: ResolvedResponsive,
): KloqView | null {
  if (!cfg.enabled || collapsedFrom === null) return null;
  if (!Number.isFinite(width) || width < cfg.breakpoint) return null;
  if (collapsedTo !== null && intent !== collapsedTo) return null;
  if (intent === collapsedFrom) return null;
  return collapsedFrom;
}
