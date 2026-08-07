import { describe, expect, it } from "vitest";
import {
  announceAllDay,
  announceCalendar,
  announceColor,
  announceCreated,
  announceDeleted,
  announceDuplicated,
  announceMoved,
  announceRefused,
  announceResized,
  announceReverted,
  announceSelection,
  announceSpanned,
  announceUndo,
  announceView,
  count,
  describeRange,
  describeUnavailable,
  describeWhen,
  eventName,
} from "./announce";

describe("eventName", () => {
  it("names an untitled event rather than saying nothing", () => {
    expect(eventName({})).toBe("Untitled event");
    expect(eventName({ title: "   " })).toBe("Untitled event");
    expect(eventName(undefined)).toBe("Untitled event");
  });
  it("trims nothing off a real title", () => {
    expect(eventName({ title: "Design review" })).toBe("Design review");
  });
});

describe("count", () => {
  it("never says '1 events'", () => {
    expect(count(1, "event")).toBe("1 event");
    expect(count(0, "event")).toBe("0 events");
    expect(count(3, "event")).toBe("3 events");
  });
  it("takes an irregular plural", () => {
    expect(count(2, "day", "days")).toBe("2 days");
  });
});

describe("describeWhen", () => {
  it("puts the day before the time", () => {
    expect(describeWhen({ day: "Tuesday", time: "10:00 AM – 11:30 AM" })).toBe(
      "Tuesday, 10:00 AM – 11:30 AM",
    );
  });
  it("says 'all day' instead of a range", () => {
    expect(
      describeWhen({ day: "Tuesday", time: "10:00 AM – 11:30 AM", allDay: true }),
    ).toBe("Tuesday, all day");
  });
  it("drops the half it does not have", () => {
    expect(describeWhen({ time: "10:00 AM – 11:30 AM" })).toBe(
      "10:00 AM – 11:30 AM",
    );
    expect(describeWhen({ day: "Tuesday" })).toBe("Tuesday");
    expect(describeWhen({})).toBe("");
    expect(describeWhen(undefined)).toBe("");
  });
});

describe("event announcements", () => {
  const ev = { title: "Design review" };
  const when = { day: "Tuesday", time: "10:00 AM – 11:30 AM" };

  it("moves", () => {
    expect(announceMoved(ev, when)).toBe(
      "Design review moved to Tuesday, 10:00 AM – 11:30 AM",
    );
  });

  it("resizes", () => {
    expect(announceResized(ev, { time: "10:00 AM – 11:30 AM" })).toBe(
      "Design review resized to 10:00 AM – 11:30 AM",
    );
  });

  it("spans", () => {
    expect(announceSpanned(ev, { day: "Mon to Wed", allDay: true })).toBe(
      "Design review now spans Mon to Wed, all day",
    );
  });

  it("creates an untitled event without pretending it has a name", () => {
    expect(announceCreated({}, when)).toBe(
      "New event created, Tuesday, 10:00 AM – 11:30 AM",
    );
    expect(announceCreated(ev, when)).toBe(
      "Design review created, Tuesday, 10:00 AM – 11:30 AM",
    );
  });

  it("duplicates", () => {
    expect(announceDuplicated(ev, { day: "Tuesday", time: "11:30 AM – 1:00 PM" })).toBe(
      "Design review duplicated to Tuesday, 11:30 AM – 1:00 PM",
    );
  });

  it("deletes one by name and many by count", () => {
    expect(announceDeleted([])).toBe("");
    expect(announceDeleted([ev])).toBe("Design review deleted");
    expect(announceDeleted([ev, {}, { title: "Lunch" }])).toBe("3 events deleted");
  });

  it("recolours", () => {
    expect(announceColor([ev], "violet")).toBe("Design review is now violet");
    expect(announceColor([ev, {}], "violet")).toBe("2 events are now violet");
    expect(announceColor([], "violet")).toBe("");
  });

  it("names the calendar an event moved to, never the id", () => {
    expect(announceCalendar(ev, "Work")).toBe("Design review moved to Work");
    expect(announceCalendar({}, "Work")).toBe("Untitled event moved to Work");
  });

  it("promotes to and demotes from the all-day lane", () => {
    expect(announceAllDay(ev, true, { day: "Tuesday" })).toBe(
      "Design review is now all day, Tuesday",
    );
    expect(
      announceAllDay(ev, false, { day: "Tuesday", time: "9:00 AM – 10:00 AM" }),
    ).toBe(
      "Design review is no longer all day, moved to Tuesday, 9:00 AM – 10:00 AM",
    );
  });
});

describe("history, selection, navigation", () => {
  it("acknowledges undo without describing it", () => {
    expect(announceUndo()).toBe("Undone");
  });

  it("counts the selection, and says when there isn't one", () => {
    expect(announceSelection(0)).toBe("Selection cleared");
    expect(announceSelection(1)).toBe("1 event selected");
    expect(announceSelection(4)).toBe("4 events selected");
  });

  it("says the view and where it is", () => {
    expect(announceView("Week view", "4 August to 10 August")).toBe(
      "Week view, 4 August to 10 August",
    );
    expect(announceView("Agenda view")).toBe("Agenda view");
  });

  it("collapses a range whose ends are the same day", () => {
    const fmt = (d: Date) => `day ${d.getDate()}`;
    const day = new Date(2026, 7, 4);
    expect(describeRange([day], fmt)).toBe("day 4");
    expect(describeRange([day, day], fmt)).toBe("day 4");
    expect(describeRange([day, new Date(2026, 7, 10)], fmt)).toBe(
      "day 4 to day 10",
    );
    expect(describeRange([], fmt)).toBe("");
  });
});

describe("the assertive channel", () => {
  it("names the event that could not be saved", () => {
    expect(announceReverted([{ title: "Design review" }])).toBe(
      "Design review could not be saved and was put back",
    );
  });
  it("counts a batch", () => {
    expect(announceReverted([{}, {}])).toBe(
      "2 changes could not be saved and were put back",
    );
  });
  it("still says something when the events are already gone", () => {
    expect(announceReverted([])).toBe("Change could not be saved and was undone");
  });
});

describe("refusals", () => {
  it("says what did not happen, per gesture", () => {
    const e = { title: "Design review" };
    expect(announceRefused("move", e)).toBe("Design review cannot be moved there");
    expect(announceRefused("resize", e)).toBe(
      "Design review cannot be resized that far",
    );
    expect(announceRefused("span", e)).toBe("Design review cannot span those days");
    expect(announceRefused("duplicate", e)).toBe(
      "Design review cannot be duplicated there",
    );
    expect(announceRefused("paste", e)).toBe("Design review cannot be pasted there");
  });
  it("has no event to name on a create", () => {
    expect(announceRefused("create")).toBe("Cannot create an event there");
    // and passing one anyway does not change it
    expect(announceRefused("create", { title: "x" })).toBe(
      "Cannot create an event there",
    );
  });
  it("falls back to the untitled name like every other builder", () => {
    expect(announceRefused("move", {})).toBe("Untitled event cannot be moved there");
    expect(announceRefused("move")).toBe("Untitled event cannot be moved there");
  });
});

describe("describeUnavailable", () => {
  it("names the day and the range", () => {
    expect(
      describeUnavailable({ day: "Monday, August 10", time: "12:00 PM – 1:00 PM" }),
    ).toBe("Unavailable, Monday, August 10, 12:00 PM – 1:00 PM");
  });
  it("still says something with nothing to qualify it", () => {
    expect(describeUnavailable({})).toBe("Unavailable");
  });
});
