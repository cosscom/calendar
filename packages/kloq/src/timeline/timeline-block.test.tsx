// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { TimelineBlock, formatBarRange } from "./timeline-block";
import { SettingsProvider } from "../calendar/settings-context";
import { createSettings } from "../lib/calendar-config";
import { resolveWindow } from "../lib/timeline-window";
import { asPlacementId, type CalEvent, type PlacedEvent } from "../lib/calendar-types";

/**
 * The trap this guards against: a timeline placement's `startMin`/`endMin`
 * are minutes from the WINDOW ORIGIN, not midnight (`../lib/timeline-window.ts`'s
 * doc). A window starting at a non-midnight hour makes the bug visible —
 * treating `startMin` as a plain minute-of-day reads a wall-clock time
 * `windowStartHour` earlier than the truth.
 */
const WINDOW = resolveWindow({
  start: new Date(2026, 8, 1, 8, 0),
  end: new Date(2026, 8, 1, 18, 0),
  slotMinutes: 30,
  pxPerSlot: 40,
});

describe("formatBarRange — window-relative minutes, not midnight-relative", () => {
  it("converts through the window origin: 60 minutes into an 08:00 window is 9 AM, never 1 AM", () => {
    const g = createSettings({});
    // 60 min into an 08:00 window = 09:00, not 00:60 = 01:00
    const text = formatBarRange(WINDOW, g, 60, 120);
    expect(text).toBe("9 AM – 10 AM");
    expect(text).not.toContain("1 AM");
  });
});

describe("TimelineBlock — static render uses the same window-relative conversion", () => {
  afterEach(cleanup);

  it("renders the wall-clock time, not the window-relative minute read as midnight-relative", () => {
    const source: CalEvent = {
      id: "e1",
      title: "Standup",
      color: "blue",
      start: "2026-09-01T09:00:00",
      end: "2026-09-01T10:00:00",
    } as CalEvent;

    const event: PlacedEvent = {
      id: asPlacementId("e1"),
      title: "Standup",
      color: "blue",
      allDay: false,
      laneIndex: 0,
      endLaneIndex: 0,
      dayIndex: 0,
      endDayIndex: 0,
      startMin: 60,
      endMin: 120,
      segment: { i: 0, n: 1 },
      source,
    };

    render(
      <SettingsProvider value={createSettings({})}>
        <TimelineBlock
          event={event}
          window={WINDOW}
          left={0}
          width={100}
          top={0}
          height={26}
          selected={false}
          registerNode={() => {}}
        />
      </SettingsProvider>,
    );

    const timeEl = screen.getByText("9 AM – 10 AM");
    expect(timeEl.getAttribute("data-slot")).toBe("event-time");
    expect(screen.queryByText(/1 AM/)).toBeNull();
  });
});
