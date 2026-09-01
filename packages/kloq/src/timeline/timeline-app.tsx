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
import { formatInstant } from "../lib/instant";
import { projectTimeline } from "../lib/timeline-projection";
import { instantAtMinute, type TimelineWindow } from "../lib/timeline-window";
import type { Lane, LaneAdapter } from "../lib/lane";
import { TimelineGrid } from "./timeline-grid";
import { TimelineHeader } from "./timeline-header";
import { useTimelineDrag, type TimelineCreateInput } from "./use-timeline-drag";

const GUTTER_WIDTH = 160;
const ROW_HEIGHT = 48;
const BAR_HEIGHT = 24;

export interface TimelineAppProps {
  lanes: readonly Lane[];
  adapter: LaneAdapter;
  window: TimelineWindow;
  selectedId: string | null;
  onSelect?: (id: string | null, opts?: { isNew?: boolean }) => void;
}

export function TimelineApp({
  lanes,
  adapter,
  window,
  selectedId,
  onSelect,
}: TimelineAppProps) {
  const g = useKloqSettings();
  const store = useKloqStore();
  const events = useStoreEvents(store);
  const { constraints } = useConstraints();

  const scrollRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const draftRef = useRef<HTMLDivElement>(null);
  const registry = useRef(new Map<string, HTMLElement>()).current;

  // Task 15 replaces this with `zoomWindow(window, g.zoom)`; for now the
  // window is used exactly as the host resolved it.
  const zoomed = window;

  const projected = useMemo(
    () => projectTimeline(events, lanes, zoomed, adapter),
    [events, lanes, zoomed, adapter],
  );

  const registerNode = useMemo(
    () => (id: string, node: HTMLElement | null) => {
      if (node) registry.set(id, node);
      else registry.delete(id);
    },
    [registry],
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
    openEditor: (id) => onSelect?.(id),
    onCanvasClick: () => onSelect?.(null),
  });

  return (
    <div className="flex h-full flex-col" data-slot="timeline">
      <TimelineHeader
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
          selectedId={selectedId}
        />
        <div ref={draftRef} className="pointer-events-none absolute" hidden />
      </div>
    </div>
  );
}
