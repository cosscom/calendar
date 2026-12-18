// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render } from "@testing-library/react";
import { useRef } from "react";
import { AttendeeChip } from "./attendee-chip";
import type { KloqProps } from "./calendar-app";
import type { EventPanelProps } from "./slots";
import { usePanelKeys } from "./use-panel-keys";
import { Kloq } from "../kloq";
import type { CalEvent } from "../lib/calendar-types";
import { ANCHOR } from "../test/fixtures";

const WIDTH = 700;
const HOUR = 64;
const COLUMN = WIDTH / 7;

const at = (day: number, hour: number, minute = 0) => ({
  clientX: (day + 0.5) * COLUMN,
  clientY: (hour + minute / 60) * HOUR,
});

function mount(events: CalEvent[], extra: KloqProps = {}) {
  const onEventsChange = vi.fn();
  const r = render(
    <div style={{ height: 800 }}>
      <Kloq
        events={events}
        onEventsChange={onEventsChange}
        view="week"
        date={ANCHOR}
        persistence={false}
        hourHeight={HOUR}
        zoom={4}
        {...extra}
      />
    </div>,
  );
  const root = r.container.querySelector<HTMLElement>("[data-kloq-root]")!;
  const canvas = r.container.querySelector<HTMLElement>("[data-kloq-live-page] [data-cal-canvas]")!;
  if (canvas) {
    canvas.getBoundingClientRect = () =>
      ({ left: 0, top: 0, right: WIDTH, bottom: 24 * HOUR, width: WIDTH, height: 24 * HOUR, x: 0, y: 0 }) as DOMRect;
  }
  act(() => {
    root.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true }));
  });
  const click = (point: { clientX: number; clientY: number }) => {
    act(() => void fireEvent.pointerDown(canvas, { button: 0, pointerId: 1, ...point }));
    act(() => void fireEvent.pointerUp(window, { pointerId: 1, ...point }));
  };
  return { ...r, root, canvas, onEventsChange, click };
}

describe("<Kloq> createOnSingleClick", () => {
  afterEach(cleanup);

  it("creates one timed draft on a single click and does not create a second on double-click", () => {
    const onCommit = vi.fn();
    const { canvas, click } = mount([], {
      creatable: true,
      createOnSingleClick: true,
      components: { EventPanel: () => null },
      onCommit,
    });
    const point = at(2, 9);
    click(point);
    expect(onCommit).toHaveBeenCalledTimes(1);
    expect(onCommit).toHaveBeenCalledWith(
      expect.objectContaining({ type: "add", event: expect.objectContaining({ title: "" }) }),
    );
    act(() => {
      fireEvent.doubleClick(canvas, point);
    });
    expect(onCommit).toHaveBeenCalledTimes(1);
  });

  it("stays off when createOnSingleClick or creatable is false", () => {
    const onCommit = vi.fn();
    mount([], {
      creatable: true,
      createOnSingleClick: false,
      components: { EventPanel: () => null },
      onCommit,
    }).click(at(2, 9));
    expect(onCommit).not.toHaveBeenCalled();

    cleanup();
    mount([], {
      creatable: false,
      createOnSingleClick: true,
      components: { EventPanel: () => null },
      onCommit,
    }).click(at(2, 9));
    expect(onCommit).not.toHaveBeenCalled();
  });

  it("respects constraints on single-click creation", () => {
    const onCommit = vi.fn();
    mount([], {
      creatable: true,
      createOnSingleClick: true,
      components: { EventPanel: () => null },
      constraints: { minDate: new Date(2026, 7, 12, 23, 0) },
      onCommit,
    }).click(at(2, 9));
    expect(onCommit).not.toHaveBeenCalled();
  });

  it("does not scroll the grid when creating from a visible pointer click", async () => {
    const scrollIntoView = vi.spyOn(Element.prototype, "scrollIntoView").mockImplementation(() => {});
    try {
      mount([], {
        events: undefined,
        creatable: true,
        createOnSingleClick: true,
        components: { EventPanel: () => null },
      }).click(at(2, 9));
      await act(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
      expect(scrollIntoView).not.toHaveBeenCalled();
    } finally {
      scrollIntoView.mockRestore();
    }
  });

  it("does not create a timed event or fire onSlotClick when clicking empty all-day lane space", () => {
    const onCommit = vi.fn();
    const onSlotClick = vi.fn();
    const { root, canvas } = mount([], {
      creatable: true,
      createOnSingleClick: true,
      components: { EventPanel: () => null },
      onCommit,
      onSlotClick,
    });
    const lane = root.querySelector<HTMLElement>("[data-kloq-live-page] [data-cal-lane]")!;
    canvas.getBoundingClientRect = () =>
      ({ left: 0, top: 80, right: WIDTH, bottom: 80 + 24 * HOUR, width: WIDTH, height: 24 * HOUR, x: 0, y: 80 }) as DOMRect;
    lane.getBoundingClientRect = () =>
      ({ left: 0, top: 40, right: WIDTH, bottom: 80, width: WIDTH, height: 40, x: 0, y: 40 }) as DOMRect;

    act(() => void fireEvent.pointerDown(lane, { button: 0, pointerId: 1, clientX: 250, clientY: 60 }));
    act(() => void fireEvent.pointerUp(window, { pointerId: 1, clientX: 250, clientY: 60 }));

    expect(onCommit).not.toHaveBeenCalled();
    expect(onSlotClick).not.toHaveBeenCalled();
  });

  it("suppresses creation when Escape is pressed before pointer movement", () => {
    const onCommit = vi.fn();
    const onSlotClick = vi.fn();
    const { canvas } = mount([], {
      creatable: true,
      createOnSingleClick: true,
      components: { EventPanel: () => null },
      onCommit,
      onSlotClick,
    });
    const point = at(2, 9);
    act(() => void fireEvent.pointerDown(canvas, { button: 0, pointerId: 1, ...point }));
    act(() => void fireEvent.keyDown(window, { key: "Escape" }));
    act(() => void fireEvent.pointerUp(window, { pointerId: 1, ...point }));

    expect(onCommit).not.toHaveBeenCalled();
    expect(onSlotClick).not.toHaveBeenCalled();
  });
});

describe("AttendeeChip optional status cycling", () => {
  afterEach(cleanup);

  const guest = { email: "sam@example.com", name: "Sam", status: "pending" as const, optional: true };

  it("omits the RSVP status button when onCycle is not supplied", () => {
    const { queryByLabelText } = render(
      <ul>
        <AttendeeChip
          attendee={guest}
          readOnly={false}
          organizer={false}
          you={false}
          onRemove={() => {}}
          onToggleOptional={() => {}}
        />
      </ul>,
    );

    expect(queryByLabelText(/Set RSVP for Sam/)).toBeNull();
    expect(queryByLabelText("Mark Sam as required")).not.toBeNull();
    expect(queryByLabelText("Remove Sam")).not.toBeNull();
  });

  it("renders the RSVP status button when onCycle is supplied", () => {
    const onCycle = vi.fn();
    const { getByLabelText } = render(
      <ul>
        <AttendeeChip
          attendee={guest}
          readOnly={false}
          organizer={false}
          you={false}
          onRemove={() => {}}
          onCycle={onCycle}
          onToggleOptional={() => {}}
        />
      </ul>,
    );

    fireEvent.click(getByLabelText(/Set RSVP for Sam/));
    expect(onCycle).toHaveBeenCalledTimes(1);
  });
});

describe("AttendeeChip optional guest controls", () => {
  afterEach(cleanup);

  const guest = { email: "sam@example.com", name: "Sam", status: "pending" as const };

  it("hides the optional toggle without a callback while retaining removal", () => {
    const onRemove = vi.fn();
    const { queryByLabelText, getByLabelText } = render(
      <ul>
        <AttendeeChip attendee={guest} readOnly={false} organizer={false} you={false} onRemove={onRemove} />
      </ul>,
    );

    expect(queryByLabelText("Mark Sam as optional")).toBeNull();
    expect(queryByLabelText("Mark Sam as required")).toBeNull();
    fireEvent.click(getByLabelText("Remove Sam"));
    expect(onRemove).toHaveBeenCalledTimes(1);
  });

  it("keeps the optional toggle functional when a callback is supplied", () => {
    const onToggleOptional = vi.fn();
    const { getByLabelText } = render(
      <ul>
        <AttendeeChip attendee={guest} readOnly={false} organizer={false} you={false}
          onRemove={() => {}} onToggleOptional={onToggleOptional} />
      </ul>,
    );

    fireEvent.click(getByLabelText("Mark Sam as optional"));
    expect(onToggleOptional).toHaveBeenCalledTimes(1);
  });
});

describe("usePanelKeys focusTitle", () => {
  afterEach(cleanup);

  function mountPanel(focusTitle?: boolean) {
    function CustomPanel({ event, isNew, getAnchor, onClose }: EventPanelProps) {
      const wrapRef = useRef<HTMLDivElement>(null);
      const inputRef = useRef<HTMLInputElement>(null);
      usePanelKeys({
        wrapRef,
        inputRef,
        eventId: event.id,
        event,
        isNew,
        readOnly: false,
        getAnchor,
        onCancel: onClose,
        ...(focusTitle === undefined ? {} : { focusTitle }),
      });
      return (
        <div ref={wrapRef}>
          <input aria-label="First field" autoFocus />
          <input ref={inputRef} aria-label="Title" />
        </div>
      );
    }

    return mount([], {
      events: undefined,
      creatable: true,
      createOnSingleClick: true,
      components: { EventPanel: CustomPanel },
    });
  }

  it("autofocuses the title input on a new event by default", async () => {
    const { click, getByLabelText } = mountPanel();
    click(at(2, 9));
    await act(() => new Promise<void>((done) => requestAnimationFrame(() => done())));
    expect(document.activeElement).toBe(getByLabelText("Title"));
  });

  it("skips autofocusing the title input when focusTitle is false", async () => {
    const { click, getByLabelText } = mountPanel(false);
    click(at(2, 9));
    await act(() => new Promise<void>((done) => requestAnimationFrame(() => done())));
    expect(document.activeElement).toBe(getByLabelText("First field"));
  });
});
