"use client";

/**
 * use-responsive — measure the calendar's own box, resolve the effective view.
 *
 * The decision lives in `lib/responsive.ts` (pure, tested); this is the
 * measurement and the reporting seam. What it returns is what renders:
 *
 * ```tsx
 * const r = useResponsiveView({ hostRef: rootRef, view: viewSetting,
 *                               responsive, onRequestView: switchView });
 * const view = resolveView(r.effective, anchorDate, ...);   // NOT viewSetting
 * ```
 *
 * Three properties, all consequences of `view` being genuinely controlled:
 *
 *  1. **Rendering never depends on a callback landing.** `effective` is a
 *     pure function of the consumer's intent and the measured width, so a
 *     host that ignores `onViewChange` still gets a correct day view — the
 *     report is for keeping them in sync, not for making it work.
 *  2. **The collapse is reported.** `onRequestView` must be the same function
 *     the toolbar switcher calls, so it lands in `onViewChange` and a
 *     controlled host sees exactly what is on screen.
 *  3. **It only undoes what it did.** The pre-collapse intent is remembered
 *     and handed back when the box widens — but only if the consumer actually
 *     adopted our report. Anything they chose themselves while narrow wins.
 *
 * It observes the component's own box, not the viewport: a 380px `<Kloq>` in
 * a sidebar on a 27" monitor is narrow, and a media query has no idea.
 */

import { useEffect, useRef, useState } from "react";
import type { KloqView } from "../lib/calendar-types";
import {
  effectiveView,
  isNarrow,
  resolveResponsive,
  restoreIntent,
  type EffectiveView,
  type ResolvedResponsive,
  type ResponsiveSetting,
} from "../lib/responsive";

export interface UseResponsiveViewOptions {
  /** the element whose width decides — the calendar root */
  hostRef: React.RefObject<HTMLElement | null>;
  /** the view setting the consumer asked for (prop or internal state) */
  view: KloqView;
  /** `<Kloq responsive>`; on by default, `false` opts out entirely */
  responsive?: ResponsiveSetting;
  /**
   * Report a view change. MUST be the same function the switcher uses, so
   * the collapse and the restore both surface through `onViewChange`.
   */
  onRequestView: (view: KloqView) => void;
}

export interface ResponsiveState extends EffectiveView {
  /** measured width of the host box, or 0 before the first observation */
  readonly width: number;
  /** below the breakpoint — drives narrow chrome as well as the collapse */
  readonly narrow: boolean;
  readonly config: ResolvedResponsive;
}

export function useResponsiveView({
  hostRef,
  view,
  responsive,
  onRequestView,
}: UseResponsiveViewOptions): ResponsiveState {
  const config = resolveResponsive(responsive);
  const [width, setWidth] = useState(0);

  /* The render-time answer. Computed every render from intent + width, so it
     is never stale and never waits on an effect — the reporting below is
     purely so a controlled host can follow, not how this works. */
  const resolved = effectiveView(width, view, config);

  /* Everything the reporting effect needs that is not width, held in a ref:
     it must re-run when the BOX changes, not when the view does, or the
     collapse it just reported would immediately re-enter and fight the host. */
  const live = useRef({ view, onRequestView, config });
  useEffect(() => {
    // no dep array — mirrors the latest render. Declared FIRST so the width
    // effect below always reads a current intent.
    live.current = { view, onRequestView, config };
  });

  /** what we collapsed away from, and what we collapsed to */
  const collapsed = useRef<{ from: KloqView; to: KloqView } | null>(null);

  useEffect(() => {
    const el = hostRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver((entries) => {
      /* `contentRect.width` rather than `borderBoxSize`: the breakpoint is
         about how much room the columns actually get, and the root's own
         padding is not room. */
      setWidth(entries[0]?.contentRect.width ?? el.clientWidth);
    });
    ro.observe(el);
    setWidth(el.clientWidth);
    return () => ro.disconnect();
  }, [hostRef]);

  useEffect(() => {
    const { view: intent, onRequestView: request, config: cfg } = live.current;
    if (!cfg.enabled || width <= 0) return;

    const back = restoreIntent(
      width,
      intent,
      collapsed.current?.from ?? null,
      collapsed.current?.to ?? null,
      cfg,
    );
    if (back !== null) {
      collapsed.current = null;
      request(back);
      return;
    }
    // wide again and nothing to hand back — forget the collapse so a later
    // narrowing remembers the view that is current THEN, not a stale one
    if (width >= cfg.breakpoint) {
      collapsed.current = null;
      return;
    }

    const next = effectiveView(width, intent, cfg);
    if (next.collapsed) {
      // remember the first collapse only: crossing the breakpoint twice
      // during a resize drag must not overwrite the original intent with the
      // collapsed view
      collapsed.current ??= { from: intent, to: next.effective };
      collapsed.current.to = next.effective;
      if (intent !== next.effective) request(next.effective);
    }
  }, [width]);

  return { ...resolved, width, narrow: isNarrow(width, config), config };
}
