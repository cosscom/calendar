"use client";

/**
 * timeline-app — composes the header, the scroller and the grid, and owns the
 * timeline's drag engine.
 *
 * Everything else comes from the contexts the calendar already provides, so
 * persistence, the optimistic commit seam, constraints and design mode all work
 * here with no extra wiring.
 *
 * Zoom is driven by the calendar's existing zoom control: `zoomWindow`
 * scales `window`'s `pxPerSlot` off `useKloqSettings().zoom`, the same
 * ladder the calendar's own hour height uses. Everything downstream
 * (`projectTimeline`, `useTimelineDrag`, the grid) reads the zoomed window,
 * never the raw prop.
 */

import { useCallback, useMemo, useRef } from "react";
import type React from "react";
import { useKloqSettings } from "../calendar/settings-context";
import { useKloqStore } from "../calendar/store-context";
import { useConstraints } from "../calendar/constraints-context";
import { useStoreEvents } from "../lib/calendar-store";
import type { CommitResult } from "../lib/drag-engine/types";
import type { CalEvent } from "../lib/event-types";
import type { PlacedEvent } from "../lib/calendar-types";
import { formatInstant } from "../lib/instant";
import { allows, NO_CONSTRAINTS } from "../lib/constraints";
import { projectTimeline } from "../lib/timeline-projection";
import { createHorizontalAxis, defaultBookingSpan, instantAtMinute, zoomWindow, type TimelineWindow } from "../lib/timeline-window";
import type { Lane, LaneAdapter } from "../lib/lane";
import type { WorkingHours } from "../calendar/time-shade";
import { TimelineGrid } from "./timeline-grid";
import { formatBarRange } from "./timeline-block";
import { DEFAULT_WORKING_HOURS } from "./timeline-shade";
import { announceCreated } from "../lib/announce";
import { DEFAULT_QUICK_ADD_MIN } from "../calendar/kloq-command";
import { useSlots } from "../calendar/slots";
import {
  slotForGesture,
  useTimelineDrag,
  type TimelineCreateInput,
} from "./use-timeline-drag";

const GUTTER_WIDTH = 160;

/**
 * How many overlapping bookings the DEFAULT row height shows before the rest
 * collapse into "+N more" — matches `all-day-lane.tsx`'s `MAX_ROWS`. A
 * module constant, not a prop: it and `ROW_HEIGHT` must stay in lockstep
 * (`maxSubRows` derives the cap FROM the height), and the one lever a host
 * already has for "show more overlaps on this lane" is `Lane.height` —
 * raising `Lane.height` raises this lane's own cap without touching every
 * other lane's row height. A separate cap prop would let the two drift and
 * break that relationship.
 */
const DEFAULT_LANE_SUBROWS = 3;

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
  /**
   * the shell's single roving tab stop (`calendar-app.tsx:705`'s
   * `rovingId`), shared across every view so Tab always lands on the same
   * logical stop the shell's focus-follow machinery (`useFocusFollow`) is
   * tracking. Omit for a standalone `TimelineApp` (outside `<Kloq>`) and it
   * falls back to the selection, then the first visible bar.
   */
  rovingId?: string | null;
  /**
   * spread into every create path (drag-create, double-click, the "New
   * booking here" menu item), same as every calendar create path
   * (`use-placement-commits.ts`'s `commitCreate`, `use-quick-create.ts`) —
   * without it a timeline booking has no source colour/attribution and
   * can't be toggled with its calendar. Omit and creates carry neither,
   * same as omitting it anywhere else in the shell.
   */
  onDefaultCalendar?: { calendarId?: string };
  /** stamped onto every create path's instants, mirroring the calendar's own authored-zone claim. */
  authoredZone?: { timeZone: string };
  /**
   * announces created bookings the same way every calendar create path
   * does (`announceCreated`) — omit and creates on the timeline are silent
   * to screen readers, unlike everywhere else in the shell.
   */
  announce?: (message: string) => void;
}

export function TimelineApp({
  lanes,
  adapter,
  window,
  selectedId,
  onSelect,
  workingHours = DEFAULT_WORKING_HOURS,
  registerNode,
  rovingId: rovingIdProp,
  onDefaultCalendar,
  authoredZone,
  announce,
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
  // analogue). `DEFAULT_LANE_SUBROWS` is the default height's stacking cap
  // (`maxSubRows`, `lib/timeline-layout.ts`) — how many overlapping bookings
  // a lane shows before the rest collapse into "+N more". 3 matches the
  // calendar's own all-day lane (`all-day-lane.tsx`'s `MAX_ROWS`); a room or
  // shift that's routinely double- or triple-booked should get a taller
  // `Lane.height` rather than a bespoke cap — there is deliberately no
  // separate "max overlaps" knob (see `Lane.height`'s own doc).
  const BAR_HEIGHT = g.densityTokens.chipHeight + 8;
  const ROW_HEIGHT = BAR_HEIGHT * DEFAULT_LANE_SUBROWS + 6;

  const zoomed = useMemo(() => zoomWindow(window, g.zoom), [window, g.zoom]);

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
        ...onDefaultCalendar,
        ...authoredZone,
        start: formatInstant(input.start),
        end: formatInstant(input.end),
      } as CalEvent;
      store.add({ ...draft, ...adapter.assign(draft, input.laneId) } as CalEvent);
      // the one create path every gesture (drag, double-click, "New booking
      // here") funnels through — announcing here, once, is what makes all
      // three shell-consistent with `use-placement-commits.ts`'s own
      // `commitCreate` instead of each needing its own announce call.
      const lane = lanes.find((l) => l.id === input.laneId);
      announce?.(
        announceCreated(
          { title: "" },
          { day: lane?.label, time: formatBarRange(zoomed, g, input.startMin, input.endMin) },
        ),
      );
      return id;
    },
    [g, store, adapter, onDefaultCalendar, authoredZone, lanes, announce, zoomed],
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
  // roving tabindex: the shell's own single tab stop when it's threaded in
  // (`calendar-app.tsx`'s `rovingId`, kept in step with `useFocusFollow`);
  // otherwise the selected bar, else the first visible one, mirroring
  // `WeekGrid`'s standalone fallback.
  const rovingId = rovingIdProp ?? selectedId ?? projected.all[0]?.id ?? null;

  // Double-click-to-create: the canvas equivalent of the calendar's
  // `onCanvasDoubleClick` (`use-quick-create.ts`), but resolved against a
  // lane + window-relative minute instead of a day column. Mirrors
  // `quickCreate`'s own constraint check (silently refuses rather than
  // creating outside what the host allows).
  const onCanvasDoubleClick = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      // The FIRST click of this double-click already ran a pointerdown
      // through the drag engine, which sets pointer capture on the canvas
      // for the tap-to-deselect gesture; a captured element becomes the
      // `target` of every subsequent pointer/mouse event in that gesture,
      // including this synthesised `dblclick` — so `e.target` can be the
      // canvas root itself rather than the row or bar actually under the
      // pointer. `elementFromPoint` is a real hit-test, unaffected by
      // capture, so fall back to it only when the direct target misses.
      const direct = e.target as HTMLElement;
      const hit = direct.closest('[data-slot="timeline-row"], [data-cal-event]')
        ? direct
        : ((document.elementFromPoint?.(e.clientX, e.clientY) as HTMLElement | null) ?? direct);
      if (hit.closest("[data-cal-event]")) return;
      const row = hit.closest('[data-slot="timeline-row"]') as HTMLElement | null;
      const laneId = row?.dataset.lane;
      if (!row || !laneId) return;

      // `trackRef` is the drag engine's SOLE horizontal origin
      // (`TimelineDragOpts.trackRef`'s doc) — reading the row's own rect
      // happened to agree today only because every row shares the track's
      // left edge; falling back to it only when `trackRef` is unset matches
      // the engine's own `trackRect()` degrade.
      const rowAxis = createHorizontalAxis(zoomed);
      const rect = trackRef.current?.getBoundingClientRect() ?? row.getBoundingClientRect();
      const rawMin = rowAxis.pxToMinutes(e.clientX - rect.left);
      const { startMin, endMin } = defaultBookingSpan(zoomed, rawMin, DEFAULT_QUICK_ADD_MIN);
      const span = slotForGesture(zoomed, startMin, endMin);
      if (!allows(constraints ?? NO_CONSTRAINTS, { gesture: "create", target: span }))
        return;

      const start = instantAtMinute(zoomed, startMin);
      const end = instantAtMinute(zoomed, endMin);
      const id = commitCreate({ laneId, startMin, endMin, start, end });
      onSelect?.(id, { isNew: true });
    },
    [zoomed, constraints, commitCreate, onSelect],
  );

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
          onCanvasDoubleClick={onCanvasDoubleClick}
          onEventPointerDown={onEventPointerDown}
          onEventActivate={onEventActivate}
          selectedId={selectedId}
          workingHours={workingHours}
          rovingId={rovingId}
          onSelect={onSelect}
          commitCreate={commitCreate}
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
