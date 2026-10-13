// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { TimelineGrid } from "./timeline-grid";
import { resolveWindow } from "../lib/timeline-window";
import { projectTimeline } from "../lib/timeline-projection";
import { byResourceId, type Lane } from "../lib/lane";
import type { CalEvent } from "../lib/event-types";
import { createRef } from "react";
import type React from "react";
import { DEFAULT_COMPONENTS, SlotsProvider } from "../calendar/slots";

const LANES: Lane[] = [
  { id: "room-a", label: "Room A" },
  { id: "room-b", label: "Room B" },
  { id: "room-c", label: "Room C" },
];

const WINDOW = resolveWindow({
  start: new Date(2026, 8, 1, 8, 0),
  end: new Date(2026, 8, 1, 18, 0),
  slotMinutes: 30,
  pxPerSlot: 40,
});

const EVENTS = [
  {
    id: "e1",
    title: "Standup",
    start: "2026-09-01T09:00:00",
    end: "2026-09-01T09:30:00",
    resourceId: "room-b",
  },
] as unknown as CalEvent[];

const renderGrid = (
  from = 0,
  to = LANES.length,
  refs: {
    canvasRef?: React.RefObject<HTMLDivElement | null>;
    trackRef?: React.RefObject<HTMLDivElement | null>;
  } = {},
) => {
  const { all } = projectTimeline(EVENTS, LANES, WINDOW, byResourceId(), {
    expand: false,
  });
  return render(
    <TimelineGrid
      lanes={LANES}
      from={from}
      to={to}
      events={all}
      window={WINDOW}
      rowHeight={48}
      barHeight={24}
      canvasRef={refs.canvasRef ?? createRef()}
      trackRef={refs.trackRef}
      registerNode={() => {}}
      selectedId={null}
    />,
  );
};

describe("TimelineGrid", () => {
  afterEach(cleanup);

  it("renders one row per lane in the slice", () => {
    renderGrid();
    expect(document.querySelectorAll('[data-slot="timeline-lane"]')).toHaveLength(3);
  });

  it("renders only the requested slice, so windowing needs no new props", () => {
    renderGrid(1, 3);
    expect(document.querySelectorAll('[data-slot="timeline-lane"]')).toHaveLength(2);
    expect(screen.queryByText("Room A")).toBeNull();
  });

  it("keeps a bar on its own lane's row when the slice starts mid-array", () => {
    // Regression guard: buckets are indexed against the FULL lanes array, so a
    // sliced row at position i must read bucket `from + i`. If the grid read
    // bucket `i` instead, "Standup" (room-b, bucket index 1) would render
    // under the room-c row once from=1 shifts every row down by one.
    renderGrid(1, 3);
    const roomBRow = screen.getByText("Room B").closest('[data-slot="timeline-lane"]') as HTMLElement;
    const roomCRow = screen.getByText("Room C").closest('[data-slot="timeline-lane"]') as HTMLElement;
    const bar = screen.getByText("Standup").closest("[data-cal-event]") as HTMLElement;
    expect(roomBRow.contains(bar)).toBe(true);
    expect(roomCRow.contains(bar)).toBe(false);
  });

  it("labels each row with its lane", () => {
    renderGrid();
    expect(screen.getByText("Room B")).toBeTruthy();
  });

  it("places a bar on its lane, positioned by the axis", () => {
    renderGrid();
    const bar = screen.getByText("Standup").closest("[data-cal-event]") as HTMLElement;
    // 09:00 is 60 min into the window; 30 min is 40px, so 60 min is 80px
    expect(bar.style.left).toBe("80px");
    expect(bar.style.width).toBe("40px");
  });

  it("marks bars with data-cal-event so the engine can find them", () => {
    renderGrid();
    expect(document.querySelectorAll("[data-cal-event]")).toHaveLength(1);
  });

  it("lands trackRef on the first row's own root, not the canvas", () => {
    // the engine's most dangerous invariant (`TimelineDragOpts.trackRef`'s
    // doc): a mis-wired trackRef degrades silently to the canvas frame,
    // which is 160px (GUTTER_WIDTH) off. Guard the wiring directly.
    const canvasRef = createRef<HTMLDivElement>();
    const trackRef = createRef<HTMLDivElement>();
    renderGrid(0, LANES.length, { canvasRef, trackRef });

    expect(trackRef.current).not.toBeNull();
    expect(trackRef.current?.getAttribute("data-slot")).toBe("timeline-row");
    expect(trackRef.current).not.toBe(canvasRef.current);
    expect(canvasRef.current?.contains(trackRef.current)).toBe(true);
  });
});

describe("TimelineGrid — slot overrides are honoured", () => {
  afterEach(cleanup);

  it("reads ResourceGutter through the slots context", () => {
    const { all } = projectTimeline(EVENTS, LANES, WINDOW, byResourceId(), { expand: false });
    render(
      <SlotsProvider
        value={{
          ...DEFAULT_COMPONENTS,
          ResourceGutter: ({ lane }) => <div data-testid="custom-gutter">{lane.label} (custom)</div>,
        }}
      >
        <TimelineGrid
          lanes={LANES}
          from={0}
          to={LANES.length}
          events={all}
          window={WINDOW}
          rowHeight={48}
          barHeight={24}
          canvasRef={createRef()}
          registerNode={() => {}}
          selectedId={null}
        />
      </SlotsProvider>,
    );
    expect(screen.getByText("Room A (custom)")).toBeTruthy();
    expect(screen.getAllByTestId("custom-gutter")).toHaveLength(3);
  });

  it("reads TimelineBlock through the slots context (two levels down, via TimelineRow's own default)", () => {
    const { all } = projectTimeline(EVENTS, LANES, WINDOW, byResourceId(), { expand: false });
    render(
      <SlotsProvider
        value={{
          ...DEFAULT_COMPONENTS,
          TimelineBlock: ({ event }) => <div data-testid="custom-block">{event.title}!!</div>,
        }}
      >
        <TimelineGrid
          lanes={LANES}
          from={0}
          to={LANES.length}
          events={all}
          window={WINDOW}
          rowHeight={48}
          barHeight={24}
          canvasRef={createRef()}
          registerNode={() => {}}
          selectedId={null}
        />
      </SlotsProvider>,
    );
    expect(screen.getByText("Standup!!")).toBeTruthy();
    expect(document.querySelectorAll("[data-cal-event]")).toHaveLength(0);
  });
});
