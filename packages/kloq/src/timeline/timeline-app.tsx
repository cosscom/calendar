"use client";

/**
 * timeline-app — composes the header, the scroller and the grid, and owns the
 * timeline's drag engine.
 *
 * Everything else comes from the contexts the calendar already provides, so
 * persistence, the optimistic commit seam, constraints and design mode all work
 * here with no extra wiring.
 *
 * Zoom is not wired yet: `window` is used exactly as passed. A later task
 * layers `zoomWindow` in here without touching anything else in this file.
 */

import { useCallback, useMemo, useRef } from "react";
import { useKloqSettings } from "../calendar/settings-context";
import { useKloqStore } from "../calendar/store-context";
import { useConstraints } from "../calendar/constraints-context";
import { useStoreEvents } from "../lib/calendar-store";
import type { CommitResult } from "../lib/drag-engine/types";
import type { CalEvent } from "../lib/event-types";
import type { PlacedEvent } from "../lib/calendar-types";
import { formatInstant } from "../lib/instant";
import { projectTimeline } from "../lib/timeline-projection";
import { instantAtMinute, type TimelineWindow } from "../lib/timeline-window";
import type { Lane, LaneAdapter } from "../lib/lane";
import type { WorkingHours } from "../calendar/time-shade";
import { TimelineGrid } from "./timeline-grid";
import { formatBarRange } from "./timeline-block";
import { DEFAULT_WORKING_HOURS } from "./timeline-shade";
import { useSlots } from "../calendar/slots";
import { useTimelineDrag, type TimelineCreateInput } from "./use-timeline-drag";

const GUTTER_WIDTH = 160;

export interface TimelineAppProps {
  lanes: readonly Lane[];
  adapter: LaneAdapter;
  window: TimelineWindow;
  selectedId: string | null;
  onSelect?: (id: string | null, opts?: { isNew?: boolean }) => void;
  /** false = no working-hours tint, mirroring `Kloq`'s own `workingHours` prop */
  workingHours?: WorkingHours | false;
  /**
   * the SHELL's own node registry (`calendar-app.tsx`'s `registry`/`registerNode`),
   * not a private one — the event panel's `getAnchor` (`calendar-app.tsx:1227`)
   * looks a placement's node up in the shell's registry, and `useRevertAnimation`/
   * `useHistory` read the same map. A timeline that registered into its own
   * `Map` left every one of those blind to timeline bars; there is exactly
   * one registry per `<Kloq>` instance, and this is it.
   */
  registerNode: (id: string, node: HTMLElement | null) => void;
}

export function TimelineApp({
  lanes,
  adapter,
  window,
  selectedId,
  onSelect,
  workingHours = DEFAULT_WORKING_HOURS,
  registerNode,
}: TimelineAppProps) {
  const C = useSlots();
  const g = useKloqSettings();
  const store = useKloqStore();
  const events = useStoreEvents(store);
  const { constraints } = useConstraints();

  const scrollRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const draftRef = useRef<HTMLDivElement>(null);

  // bar/row geometry responds to density, like the calendar's own event
  // blocks do (`densityTokens.chipHeight` is the built-in single-line-chip
  // analogue); a fixed cap of two stacked bars per lane is kept, matching
  // the previous 48/24 ratio.
  const BAR_HEIGHT = g.densityTokens.chipHeight + 8;
  const ROW_HEIGHT = BAR_HEIGHT * 2 + 6;

  // Task 15 replaces this with `zoomWindow(window, g.zoom)`; for now the
  // window is used exactly as the host resolved it.
  const zoomed = window;

  const projected = useMemo(
    () => projectTimeline(events, lanes, zoomed, adapter),
    [events, lanes, zoomed, adapter],
  );

  const commitCreate = useCallback(
    (input: TimelineCreateInput): string => {
      const id = g.makeId();
      const draft: CalEvent = {
        id,
        title: "",
        start: formatInstant(input.start),
        end: formatInstant(input.end),
      };
      store.add({ ...draft, ...adapter.assign(draft, input.laneId) } as CalEvent);
      return id;
    },
    [g, store, adapter],
  );

  const commitMove = useCallback(
    (
      id: string,
      patch: { laneId: string; startMin: number; endMin: number },
    ): CommitResult => {
      const ev = store.get(id);
      if (!ev) return;
      store.update(id, {
        ...adapter.assign(ev, patch.laneId),
        start: formatInstant(instantAtMinute(zoomed, patch.startMin)),
        end: formatInstant(instantAtMinute(zoomed, patch.endMin)),
      });
    },
    [store, adapter, zoomed],
  );

  const commitResize = useCallback(
    (id: string, patch: { startMin: number; endMin: number }): CommitResult => {
      store.update(id, {
        start: formatInstant(instantAtMinute(zoomed, patch.startMin)),
        end: formatInstant(instantAtMinute(zoomed, patch.endMin)),
      });
    },
    [store, zoomed],
  );

  const { onCanvasPointerDown, onEventPointerDown } = useTimelineDrag({
    lanes,
    from: 0,
    to: lanes.length,
    window: zoomed,
    constraints,
    canvasRef,
    trackRef,
    scrollRef,
    draftRef,
    rowHeight: ROW_HEIGHT,
    snapMinutes: zoomed.slotMinutes,
    minDurationMinutes: zoomed.slotMinutes,
    commitCreate,
    commitMove,
    commitResize,
    // the SAME conversion the static render uses (`TimelineBlock`'s
    // `formatBarRange`) — the drag engine's own `startMin`/`endMin` are also
    // window-relative, so this must go through `instantAtMinute` too, or the
    // live label would disagree with the committed one.
    formatBarTime: (startMin, endMin) =>
      formatBarRange(zoomed, g, startMin, endMin),
    openEditor: (id) => onSelect?.(id),
    onCanvasClick: () => onSelect?.(null),
  });

  const onEventActivate = useCallback(
    (event: PlacedEvent) => onSelect?.(event.id),
    [onSelect],
  );
  // roving tabindex: the selected bar when there is one, else the first
  // visible bar — mirroring `WeekGrid`'s single-tab-stop pattern.
  const rovingId = selectedId ?? projected.all[0]?.id ?? null;

  return (
    <div className="flex h-full flex-col" data-slot="timeline">
      <C.TimelineHeader
        window={zoomed}
        locale={g.locale}
        gutterWidth={GUTTER_WIDTH}
      />
      <div ref={scrollRef} className="relative flex-1 overflow-auto">
        <TimelineGrid
          lanes={lanes}
          from={0}
          to={lanes.length}
          events={projected.all}
          window={zoomed}
          rowHeight={ROW_HEIGHT}
          barHeight={BAR_HEIGHT}
          canvasRef={canvasRef}
          trackRef={trackRef}
          registerNode={registerNode}
          onCanvasPointerDown={onCanvasPointerDown}
          onEventPointerDown={onEventPointerDown}
          onEventActivate={onEventActivate}
          selectedId={selectedId}
          workingHours={workingHours}
          rovingId={rovingId}
        />
        {/*
          The draft's containing block must reproduce `trackRef`'s horizontal
          origin (the track starts `GUTTER_WIDTH` px into the canvas — see
          `TimelineDragOpts.trackRef`'s doc) and `canvasRef`'s vertical origin
          (the canvas's own top, since nothing sits above it inside the
          scroller). This wrapper is that frame; the engine writes plain
          track/canvas-relative `left`/`top`/`width`/`height` onto `draftRef`
          itself, same as `week-grid.tsx`'s draft.
        */}
        <div className="absolute" style={{ left: GUTTER_WIDTH, top: 0 }}>
          <div ref={draftRef} hidden data-cal-draft className="absolute z-30">
            <span aria-hidden data-slot="draft-bar" />
            <span data-slot="draft-label" />
          </div>
        </div>
      </div>
    </div>
  );
}
