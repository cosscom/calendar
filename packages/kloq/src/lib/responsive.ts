/**
 * responsive.ts — collapsing to a narrow layout, ADVISORY by default.
 *
 * Tier 4 item 22's third bullet. A seven-column week squeezed into 360px is
 * unusable: at that width a column is ~43px, an event title is one word, and
 * the drag engine's day-column hit targets are narrower than a fingertip.
 * `lib/navigation.ts` and the view system already support `"day"` and
 * `"agenda"`, so the layout exists — the only question is *who decides*.
 *
 * ## Why this is opt-in rather than automatic
 *
 * `view` is now genuinely controlled (Tier 1b). A controlled prop that the
 * component silently overrides is not a controlled prop: the host renders
 * `<Kloq view="week" />`, the component draws a day, and there is no state
 * anywhere that says so. Every consequence of that is bad —
 *
 *  - the host's own view switcher shows "Week" highlighted over a day grid
 *  - a re-render with the same prop can un-collapse or re-collapse depending
 *    on nothing the host can observe
 *  - server and client disagree, because width is unknowable during SSR, so
 *    every automatic collapse is a hydration mismatch by construction
 *  - a host that has already solved responsiveness (a media query around its
 *    own `view` prop — the common case for an embedded component) gets its
 *    answer fought by ours
 *
 * So: **the default is that nothing happens.** A host opts in with
 * `responsive`, and even then the collapse is *requested* through the normal
 * `onViewChange` seam rather than applied behind the prop's back — a
 * controlled host sees the request, can veto it by not honouring it, and its
 * switcher never lies. The component measures itself with a `ResizeObserver`
 * (a container query in JS, because the decision is about the component's box,
 * not the viewport's — an embedded calendar in a 400px sidebar on a 27" screen
 * is narrow), and everything that *can* be done in pure CSS is done there
 * unconditionally: see the `@media (pointer: coarse)` and container blocks in
 * `styles/kloq.css`.
 *
 * This file is the pure half — the decision, with no DOM and no React.
 */

import {
  MIN_N_DAY_VIEW,
  viewKind,
  type KloqView,
} from "./calendar-types";

/**
 * Below this the week grid stops being a week grid. 640px is where a 7-column
 * layout crosses ~80px per column — the width at which a 15-minute block can
 * no longer show a time and a title on one line.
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
 * `<Kloq responsive>` — `false`/omitted does nothing (the default), `true`
 * takes the defaults below, or an object tunes them.
 */
export type ResponsiveSetting = boolean | ResponsiveConfig | undefined;

export interface ResolvedResponsive {
  readonly enabled: boolean;
  readonly breakpoint: number;
  readonly collapseTo: KloqView;
}

export const RESPONSIVE_OFF: ResolvedResponsive = {
  enabled: false,
  breakpoint: NARROW_BREAKPOINT,
  collapseTo: "day",
};

export function resolveResponsive(
  setting: ResponsiveSetting,
): ResolvedResponsive {
  if (!setting) return RESPONSIVE_OFF;
  const cfg = setting === true ? {} : setting;
  const bp = Number.isFinite(cfg.breakpoint)
    ? Math.max(1, cfg.breakpoint as number)
    : NARROW_BREAKPOINT;
  return {
    enabled: true,
    breakpoint: bp,
    collapseTo: isNarrowSafe(cfg.collapseTo) ? cfg.collapseTo! : "day",
  };
}

/**
 * Does this view already read well in a narrow box?
 *
 * A single day column and the agenda list do; everything else (week, n-day,
 * month) puts 7 columns side by side. `1` as a number is the day view spelled
 * differently and `resolveView` clamps it there, so it counts too.
 */
export function isNarrowSafe(view: KloqView | undefined): boolean {
  if (view === undefined) return false;
  if (typeof view === "number") return view < MIN_N_DAY_VIEW;
  return NARROW_SAFE_VIEWS.includes(view);
}

/**
 * The view a box of `width` should show — or `null` for "no opinion".
 *
 * `null`, not "the same view", on purpose: the caller has to distinguish
 * "collapse to this" from "I have nothing to say", because un-collapsing is
 * NOT this function's job. Restoring the previous view requires remembering
 * what it was before the collapse, which is state, which is the hook's
 * problem (`useResponsiveView`). A pure function that returned `"week"` when
 * wide would stomp a host that had genuinely switched to Day on a big screen.
 */
export function collapseView(
  width: number,
  view: KloqView,
  cfg: ResolvedResponsive,
): KloqView | null {
  if (!cfg.enabled) return null;
  if (!Number.isFinite(width) || width <= 0) return null;
  if (width >= cfg.breakpoint) return null;
  if (isNarrowSafe(view)) return null;
  // month is a grid of 7 columns too, but collapsing it loses a whole month
  // of context for a host that deliberately asked for the overview; the
  // agenda is the honest narrow equivalent, so respect an explicit
  // `collapseTo` and otherwise take the day
  return cfg.collapseTo;
}

/** Is this box narrow enough that touch-sized chrome is warranted? */
export function isNarrow(width: number, cfg: ResolvedResponsive): boolean {
  return Number.isFinite(width) && width > 0 && width < cfg.breakpoint;
}

/**
 * Should a collapse be undone at this width?
 *
 * Only ever true for a view WE collapsed away from (`from`), and only once
 * the box is wide enough again. Anything the user chose while narrow wins:
 * `current` having drifted off `to` means they picked something themselves,
 * and quietly yanking them back to Week when the sidebar reopens would be the
 * automatic-override problem all over again, just delayed.
 */
export function restoreView(
  width: number,
  current: KloqView,
  collapsedFrom: KloqView | null,
  collapsedTo: KloqView | null,
  cfg: ResolvedResponsive,
): KloqView | null {
  if (!cfg.enabled || collapsedFrom === null) return null;
  if (!Number.isFinite(width) || width < cfg.breakpoint) return null;
  if (collapsedTo !== null && current !== collapsedTo) return null;
  return collapsedFrom;
}

/** Kinds that mean "many columns at once" — what narrow can't hold. */
export function isMultiColumn(view: KloqView): boolean {
  const kind = viewKind(view);
  return kind === "week" || kind === "days" || kind === "month";
}
