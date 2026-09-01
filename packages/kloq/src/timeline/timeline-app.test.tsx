// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import { TimelineApp } from "./timeline-app";
import { SettingsProvider } from "../calendar/settings-context";
import { StoreProvider } from "../calendar/store-context";
import { DEFAULT_COMPONENTS, SlotsProvider } from "../calendar/slots";
import { InternalStore } from "../lib/calendar-store";
import { createSettings } from "../lib/calendar-config";
import { byResourceId, type Lane } from "../lib/lane";
import { parseInstant } from "../lib/instant";
import { resolveWindow } from "../lib/timeline-window";

function rect(partial: Partial<DOMRect>): DOMRect {
  return { x: 0, y: 0, width: 0, height: 0, top: 0, right: 0, bottom: 0, left: 0, toJSON: () => ({}), ...partial };
}

const LANES: Lane[] = [{ id: "room-a", label: "Room A" }];
const WINDOW = resolveWindow({
  start: new Date(2026, 8, 1, 8, 0),
  end: new Date(2026, 8, 1, 18, 0),
  slotMinutes: 30,
  pxPerSlot: 40,
});

function mount(onSelect = vi.fn()) {
  const store = new InternalStore([], false);
  const g = createSettings({});
  const utils = render(
    <SettingsProvider value={g}>
      <StoreProvider value={store}>
        <TimelineApp
          lanes={LANES}
          adapter={byResourceId()}
          window={WINDOW}
          selectedId={null}
          onSelect={onSelect}
        />
      </StoreProvider>
    </SettingsProvider>,
  );
  return { store, onSelect, ...utils };
}

describe("TimelineApp — create commits through the store", () => {
  afterEach(cleanup);

  it("commits a new event on the right lane with the right instants", () => {
    const { container, store } = mount();

    const canvasEl = container.querySelector('[data-slot="timeline-canvas"]') as HTMLElement;
    const rowEl = container.querySelector('[data-slot="timeline-row"]') as HTMLElement;
    expect(canvasEl).toBeTruthy();
    expect(rowEl).toBeTruthy();

    // one lane, ROW_HEIGHT (48px) tall; the row starts GUTTER_WIDTH (160px)
    // into the canvas, same as the real layout (gutter + row as flex siblings)
    canvasEl.getBoundingClientRect = () => rect({ top: 0, bottom: 48, left: 0, right: 960 });
    rowEl.getBoundingClientRect = () => rect({ top: 0, bottom: 48, left: 160, right: 960 });

    // window starts 8:00; 40px per 30-min slot = 80px/hour.
    // clientX 240 = trackLeft(160) + 80px = 60 min in = 9:00.
    // clientX 320 = trackLeft(160) + 160px = 120 min in = 10:00.
    act(() => {
      canvasEl.dispatchEvent(
        Object.assign(new Event("pointerdown", { bubbles: true }), {
          button: 0,
          ctrlKey: false,
          clientX: 240,
          clientY: 10,
          pointerId: 1,
        }),
      );
    });
    act(() => {
      window.dispatchEvent(
        Object.assign(new Event("pointermove"), { pointerId: 1, clientX: 320, clientY: 10 }),
      );
    });
    act(() => {
      window.dispatchEvent(Object.assign(new Event("pointerup"), { pointerId: 1 }));
    });

    const events = store.getSnapshot();
    expect(events).toHaveLength(1);
    const ev = events[0] as unknown as { resourceId?: string; start: string; end: string };
    expect(ev.resourceId).toBe("room-a");
    expect(parseInstant(ev.start)).toBe(new Date(2026, 8, 1, 9, 0).getTime());
    expect(parseInstant(ev.end)).toBe(new Date(2026, 8, 1, 10, 0).getTime());
  });
});

describe("TimelineApp — slot overrides are honoured", () => {
  afterEach(cleanup);

  it("reads TimelineHeader through the slots context", () => {
    render(
      <SlotsProvider
        value={{ ...DEFAULT_COMPONENTS, TimelineHeader: () => <div data-testid="custom-header" /> }}
      >
        <SettingsProvider value={createSettings({})}>
          <StoreProvider value={new InternalStore([], false)}>
            <TimelineApp
              lanes={LANES}
              adapter={byResourceId()}
              window={WINDOW}
              selectedId={null}
            />
          </StoreProvider>
        </SettingsProvider>
      </SlotsProvider>,
    );
    expect(screen.getByTestId("custom-header")).toBeTruthy();
    expect(document.querySelector('[data-slot="timeline-header"]')).toBeNull();
  });

  it("reads TimelineRow through the slots context", () => {
    render(
      <SlotsProvider
        value={{
          ...DEFAULT_COMPONENTS,
          TimelineRow: ({ lane }) => <div data-testid="custom-row">{lane.label}</div>,
        }}
      >
        <SettingsProvider value={createSettings({})}>
          <StoreProvider value={new InternalStore([], false)}>
            <TimelineApp
              lanes={LANES}
              adapter={byResourceId()}
              window={WINDOW}
              selectedId={null}
            />
          </StoreProvider>
        </SettingsProvider>
      </SlotsProvider>,
    );
    expect(screen.getByTestId("custom-row")).toBeTruthy();
    expect(document.querySelector('[data-slot="timeline-row"]')).toBeNull();
  });
});
