import { describe, expect, it } from "vitest";
import { calendarChoices, calendarSummary } from "./calendar-field";
import type { CalendarAccount, CalendarSource } from "../lib/calendar-sources";

/**
 * The picker's rules, without rendering — the same shape `rrule-builder.test`
 * takes. Two invariants carry the whole file:
 *
 *  - you can never be offered a calendar you can't write to, so a pick always
 *    produces an event the panel will still let you edit
 *  - the calendar you are ALREADY on is always in the list, read-only or not,
 *    or the picker would show an event as living nowhere
 */

const cal = (id: string, over: Partial<CalendarSource> = {}): CalendarSource => ({
  id,
  name: id,
  color: "blue",
  accountId: "work",
  ...over,
});

const acct = (id: string, over: Partial<CalendarAccount> = {}): CalendarAccount => ({
  id,
  label: id,
  provider: "mock",
  ...over,
});

describe("calendarChoices", () => {
  it("groups calendars under their accounts in registration order", () => {
    const groups = calendarChoices(
      [acct("work"), acct("home")],
      [cal("a"), cal("b", { accountId: "home" }), cal("c")],
    );
    expect(groups.map((g) => g.account.id)).toEqual(["work", "home"]);
    expect(groups[0].calendars.map((c) => c.id)).toEqual(["a", "c"]);
    expect(groups[1].calendars.map((c) => c.id)).toEqual(["b"]);
  });

  it("drops read-only calendars — a pick into one is uneditable on arrival", () => {
    const groups = calendarChoices(
      [acct("work")],
      [cal("a"), cal("holidays", { readOnly: true })],
    );
    expect(groups[0].calendars.map((c) => c.id)).toEqual(["a"]);
  });

  it("keeps the read-only calendar the event is already on", () => {
    const groups = calendarChoices(
      [acct("work")],
      [cal("a"), cal("holidays", { readOnly: true })],
      "holidays",
    );
    expect(groups[0].calendars.map((c) => c.id)).toEqual(["a", "holidays"]);
  });

  it("drops an account left with nothing to offer", () => {
    // the sidebar shows "connected, still syncing"; a chooser you can't
    // choose from is just a dead heading
    const groups = calendarChoices(
      [acct("work"), acct("empty")],
      [cal("a"), cal("feed", { accountId: "empty", readOnly: true })],
    );
    expect(groups.map((g) => g.account.id)).toEqual(["work"]);
  });

  it("is empty when nothing is registered — the row renders nothing at all", () => {
    expect(calendarChoices([], [])).toEqual([]);
    expect(calendarChoices([acct("work")], [])).toEqual([]);
  });

  it("still offers a calendar whose account was never registered", () => {
    // registration is two calls, so "calendars arrived first" is a real
    // ordering; `groupByAccount` synthesises the heading and we keep it
    const groups = calendarChoices([], [cal("a", { accountId: "ghost" })]);
    expect(groups).toHaveLength(1);
    expect(groups[0].account.label).toBe("ghost");
    expect(groups[0].calendars.map((c) => c.id)).toEqual(["a"]);
  });
});

describe("calendarSummary", () => {
  it("names the calendar", () => {
    expect(calendarSummary(cal("a", { name: "Work" }))).toBe("Work");
  });

  it("reads as unassigned rather than as an id nobody has seen", () => {
    expect(calendarSummary(undefined)).toBe("No calendar");
  });
});
