"use client";

/**
 * use-responsive — measure the calendar's own box (not the viewport), resolve the effective view.
 * The decision lives in `lib/responsive.ts`; render from `effective`, not the view setting.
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
  hostRef: React.RefObject<HTMLElement | null>;
  view: KloqView;
  /** `<Kloq responsive>`; on by default, `false` opts out entirely */
  responsive?: ResponsiveSetting;
  /** report a view change; MUST be the same function the switcher uses */
  onRequestView: (view: KloqView) => void;
}

export interface ResponsiveState extends EffectiveView {
  /** measured width of the host box, or 0 before the first observation */
  readonly width: number;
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
    // declared first so the width effect reads a current intent
    live.current = { view, onRequestView, config };
  });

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
    // wide again: forget the collapse so a later narrowing remembers the then-current view
    if (width >= cfg.breakpoint) {
      collapsed.current = null;
      return;
    }

    const next = effectiveView(width, intent, cfg);
    if (next.collapsed) {
      // first collapse only: a resize drag crossing twice must not overwrite the intent
      collapsed.current ??= { from: intent, to: next.effective };
      collapsed.current.to = next.effective;
      if (intent !== next.effective) request(next.effective);
    }
  }, [width]);

  return { ...resolved, width, narrow: isNarrow(width, config), config };
}
