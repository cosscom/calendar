/**
 * responsive — pure narrow-collapse decision: `intent` (what the host asked for)
 * vs `effective` (what renders). Everything reading "the current view" must use effective.
 */

import { MIN_N_DAY_VIEW, viewKind, type KloqView } from "./calendar-types";

/** Tailwind's `sm`; below it a week column is ~83px and can't fit time + title on one line. */
export const NARROW_BREAKPOINT = 640;

export const NARROW_SAFE_VIEWS: readonly KloqView[] = ["day", "agenda"];

export interface ResponsiveConfig {
  breakpoint?: number;
  collapseTo?: KloqView;
}

export type ResponsiveSetting = boolean | ResponsiveConfig | undefined;

export interface ResolvedResponsive {
  readonly enabled: boolean;
  readonly breakpoint: number;
  readonly collapseTo: KloqView;
}

export const RESPONSIVE_DEFAULT: ResolvedResponsive = {
  enabled: true,
  breakpoint: NARROW_BREAKPOINT,
  collapseTo: "day",
};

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

/** Day and agenda read well narrow; a numeric `1` is the day view spelled differently. */
export function isNarrowSafe(view: KloqView | undefined): boolean {
  if (view === undefined) return false;
  if (typeof view === "number") return view < MIN_N_DAY_VIEW;
  return NARROW_SAFE_VIEWS.includes(view);
}

export function isMultiColumn(view: KloqView): boolean {
  const kind = viewKind(view);
  // year included — twelve mini-months are the most column-hungry surface there is
  return (
    kind === "week" || kind === "days" || kind === "month" || kind === "year"
  );
}

export function isNarrow(width: number, cfg: ResolvedResponsive): boolean {
  return Number.isFinite(width) && width > 0 && width < cfg.breakpoint;
}

export interface EffectiveView {
  readonly intent: KloqView;
  readonly effective: KloqView;
  readonly collapsed: boolean;
}

/**
 * Resolve intent + width into the view that renders. An unmeasured box (0, NaN — SSR,
 * `display: none`) is "no opinion", not "narrow", so server and client agree.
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

/** View to hand back when the box widens, or `null`; only while intent is still what we collapsed to. */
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
