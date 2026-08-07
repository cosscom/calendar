import { afterEach, describe, expect, it, vi } from "vitest";
import type { CalEvent } from "./calendar-types";
import {
  accountDefaultCalendar,
  clearCalendarSources,
  conferencingLabel,
  defaultAccount,
  defaultCalendar,
  defaultCalendarId,
  disconnectAccount,
  filterVisibleEvents,
  findAccount,
  findCalendar,
  getCalendarAccounts,
  getCalendarSources,
  groupByAccount,
  isEventVisible,
  isVisible,
  registerCalendarAccount,
  registerCalendarAccounts,
  registerCalendarSources,
  providerLabel,
  resolveDefaultCalendar,
  resolveEventColor,
  setAccountConferencing,
  setAccountDefaultCalendar,
  setCalendarVisible,
  setDefaultAccount,
  setDefaultCalendar,
  subscribeCalendarSources,
  toggleCalendarVisible,
  visibleCalendarIds,
  type CalendarAccount,
  type CalendarSource,
} from "./calendar-sources";

const cal = (id: string, over: Partial<CalendarSource> = {}): CalendarSource => ({
  id,
  name: id,
  color: "blue",
  accountId: "acct",
  ...over,
});

/** No `color` by default: an event that never picked one is the common case. */
const event = (over: Partial<CalEvent> = {}): CalEvent =>
  ({
    id: "e",
    title: "e",
    start: "2026-08-07T09:00:00+01:00",
    end: "2026-08-07T10:00:00+01:00",
    ...over,
  }) as CalEvent;

afterEach(() => clearCalendarSources());

describe("registry", () => {
  it("keeps registration order and replaces a re-registered id in place", () => {
    registerCalendarSources(cal("a"), cal("b"), cal("c"));
    registerCalendarSources(cal("b", { name: "renamed" }));

    expect(getCalendarSources().map((s) => s.id)).toEqual(["a", "b", "c"]);
    expect(getCalendarSources()[1].name).toBe("renamed");
  });

  it("returns an unregister covering exactly that call", () => {
    registerCalendarSources(cal("keep"));
    const off = registerCalendarSources(cal("x"), cal("y"));
    expect(getCalendarSources()).toHaveLength(3);

    off();
    expect(getCalendarSources().map((s) => s.id)).toEqual(["keep"]);
    expect(() => off()).not.toThrow();
  });

  it("registers an account and its calendars together, filling accountId in", () => {
    const off = registerCalendarAccount(
      { id: "work", label: "work@x.com", provider: "mock" },
      { id: "w1", name: "Work", color: "violet" },
    );

    expect(getCalendarAccounts().map((a) => a.id)).toEqual(["work"]);
    expect(getCalendarSources()[0].accountId).toBe("work");

    off();
    expect(getCalendarAccounts()).toHaveLength(0);
    expect(getCalendarSources()).toHaveLength(0);
  });

  it("notifies subscribers on registration, visibility and default changes", () => {
    const spy = vi.fn();
    const off = subscribeCalendarSources(spy);

    registerCalendarSources(cal("a"), cal("b"));
    expect(spy).toHaveBeenCalledTimes(1);

    setCalendarVisible("a", false);
    expect(spy).toHaveBeenCalledTimes(2);

    setDefaultCalendar("b");
    expect(spy).toHaveBeenCalledTimes(3);

    off();
    setCalendarVisible("a", true);
    expect(spy).toHaveBeenCalledTimes(3);
  });

  it("hands out a referentially STABLE snapshot between changes", () => {
    // useSyncExternalStore compares snapshots by reference — a fresh array on
    // every read would re-render forever
    registerCalendarSources(cal("a"));
    const first = getCalendarSources();
    expect(getCalendarSources()).toBe(first);

    setCalendarVisible("a", false);
    expect(getCalendarSources()).not.toBe(first);
  });

  it("does not emit when a visibility write is a no-op", () => {
    registerCalendarSources(cal("a"));
    const spy = vi.fn();
    subscribeCalendarSources(spy);

    setCalendarVisible("a", true); // already visible
    setCalendarVisible("nope", false); // unknown id
    expect(spy).not.toHaveBeenCalled();
  });

  it("toggles visibility, treating absent as visible", () => {
    registerCalendarSources(cal("a"));
    toggleCalendarVisible("a");
    expect(isVisible(getCalendarSources()[0])).toBe(false);
    toggleCalendarVisible("a");
    expect(isVisible(getCalendarSources()[0])).toBe(true);
  });

  it("replaces rather than mutates, so memo identity invalidates", () => {
    registerCalendarSources(cal("a"));
    const before = getCalendarSources()[0];
    setCalendarVisible("a", false);
    expect(getCalendarSources()[0]).not.toBe(before);
    expect(before.visible).toBeUndefined();
  });

  it("moves the default flag rather than adding a second one", () => {
    registerCalendarSources(cal("a", { isDefault: true }), cal("b"));
    setDefaultCalendar("b");
    expect(getCalendarSources().filter((s) => s.isDefault).map((s) => s.id)).toEqual(
      ["b"],
    );
  });

  it("refuses to make a read-only calendar the default", () => {
    registerCalendarSources(cal("a", { isDefault: true }), cal("ro", { readOnly: true }));
    setDefaultCalendar("ro");
    expect(defaultCalendarId(getCalendarSources())).toBe("a");
  });
});

describe("resolveEventColor", () => {
  const sources = [cal("work", { color: "violet" })];

  it("takes the calendar's colour when the event has none of its own", () => {
    expect(resolveEventColor(event({ calendarId: "work" }), sources)).toBe("violet");
  });

  it("keeps the event's OWN colour over its calendar's", () => {
    // the rule the panel's five swatches depend on: a colour you picked is a
    // colour you keep, even on a calendar that tints everything else
    expect(
      resolveEventColor(event({ color: "rose", calendarId: "work" }), sources),
    ).toBe("rose");
  });

  it("keeps the event's own colour with no calendarId", () => {
    expect(resolveEventColor(event({ color: "rose" }), sources)).toBe("rose");
  });

  it("keeps the event's own colour when the calendarId points at nothing", () => {
    expect(resolveEventColor(event({ color: "amber", calendarId: "ghost" }), sources)).toBe(
      "amber",
    );
  });

  it("keeps the event's own colour when no sources are registered at all", () => {
    expect(resolveEventColor(event({ color: "emerald", calendarId: "work" }), [])).toBe(
      "emerald",
    );
  });

  it("falls back to the default when nobody names a colour", () => {
    expect(resolveEventColor(event({ calendarId: "ghost" }), sources)).toBe("blue");
    expect(resolveEventColor(event(), [])).toBe("blue");
  });
});

describe("visibility filtering", () => {
  const sources = [cal("on"), cal("off", { visible: false })];

  it("collects visible ids", () => {
    expect(visibleCalendarIds(sources)).toEqual(new Set(["on"]));
  });

  it("hides only events on a registered, hidden calendar", () => {
    expect(isEventVisible(event({ calendarId: "off" }), sources)).toBe(false);
    expect(isEventVisible(event({ calendarId: "on" }), sources)).toBe(true);
    // unassigned, and pointing at something unregistered: both stay visible —
    // a half-loaded account must never blank the grid
    expect(isEventVisible(event(), sources)).toBe(true);
    expect(isEventVisible(event({ calendarId: "ghost" }), sources)).toBe(true);
  });

  it("filters a list, preserving order", () => {
    const events = [
      event({ id: "1", calendarId: "on" }),
      event({ id: "2", calendarId: "off" }),
      event({ id: "3" }),
    ];
    expect(filterVisibleEvents(events, sources).map((e) => e.id)).toEqual(["1", "3"]);
  });

  it("returns the SAME array when nothing is hidden", () => {
    const events = [event({ id: "1", calendarId: "on" })];
    expect(filterVisibleEvents(events, [cal("on")])).toBe(events);
    expect(filterVisibleEvents(events, [])).toBe(events);
  });
});

describe("defaultCalendar", () => {
  it("prefers the flagged default", () => {
    expect(
      defaultCalendarId([cal("a"), cal("b", { isDefault: true })]),
    ).toBe("b");
  });

  it("falls back to the first writable visible calendar", () => {
    expect(
      defaultCalendarId([
        cal("hidden", { visible: false }),
        cal("ro", { readOnly: true }),
        cal("ok"),
      ]),
    ).toBe("ok");
  });

  it("falls back to a hidden writable calendar before a read-only one", () => {
    expect(
      defaultCalendarId([cal("ro", { readOnly: true }), cal("hidden", { visible: false })]),
    ).toBe("hidden");
  });

  it("never picks a read-only calendar, even when flagged", () => {
    expect(defaultCalendar([cal("ro", { readOnly: true, isDefault: true })])).toBeUndefined();
  });

  it("is undefined when nothing is registered", () => {
    expect(defaultCalendarId([])).toBeUndefined();
  });
});

describe("groupByAccount", () => {
  const accounts = [
    { id: "a1", label: "one", provider: "mock" },
    { id: "a2", label: "two", provider: "mock" },
  ];

  it("groups in account then calendar registration order", () => {
    const groups = groupByAccount(accounts, [
      cal("x", { accountId: "a2" }),
      cal("y", { accountId: "a1" }),
      cal("z", { accountId: "a2" }),
    ]);
    expect(groups.map((g) => [g.account.id, g.calendars.map((c) => c.id)])).toEqual([
      ["a1", ["y"]],
      ["a2", ["x", "z"]],
    ]);
  });

  it("keeps an account with no calendars — 'connected, still syncing' is a state", () => {
    const groups = groupByAccount(accounts, []);
    expect(groups).toHaveLength(2);
    expect(groups[0].calendars).toEqual([]);
  });

  it("synthesises a placeholder account for an orphan calendar", () => {
    const groups = groupByAccount([], [cal("x", { accountId: "ghost" })]);
    expect(groups).toHaveLength(1);
    expect(groups[0].account).toMatchObject({ id: "ghost", provider: "unknown" });
    expect(groups[0].calendars.map((c) => c.id)).toEqual(["x"]);
  });
});

describe("findCalendar", () => {
  it("is undefined for an absent or unknown id", () => {
    expect(findCalendar([cal("a")], undefined)).toBeUndefined();
    expect(findCalendar([cal("a")], "b")).toBeUndefined();
    expect(findCalendar([cal("a")], "a")?.id).toBe("a");
  });
});

describe("accounts registry", () => {
  it("replaces a re-registered account in place", () => {
    registerCalendarAccounts(
      { id: "a", label: "first", provider: "mock" },
      { id: "b", label: "b", provider: "mock" },
    );
    registerCalendarAccounts({ id: "a", label: "renamed", provider: "google" });
    expect(getCalendarAccounts().map((a) => a.label)).toEqual(["renamed", "b"]);
  });
});

/* ── multi-account grouping (accounts as first-class) ───────────────── */

describe("account defaults", () => {
  const acct = (id: string, over: Partial<CalendarAccount> = {}): CalendarAccount => ({
    id,
    label: id,
    provider: "mock",
    ...over,
  });

  it("defaultAccount prefers the flagged one, else the first", () => {
    expect(defaultAccount([acct("a"), acct("b")])?.id).toBe("a");
    expect(defaultAccount([acct("a"), acct("b", { isDefault: true })])?.id).toBe("b");
    expect(defaultAccount([])).toBeUndefined();
  });

  it("accountDefaultCalendar honours defaultCalendarId, scoped to the account", () => {
    const sources = [
      cal("a1", { accountId: "a" }),
      cal("a2", { accountId: "a" }),
      cal("b1", { accountId: "b" }),
    ];
    expect(accountDefaultCalendar(acct("a", { defaultCalendarId: "a2" }), sources)?.id)
      .toBe("a2");
    // an id from another account is ignored, not honoured across the boundary
    expect(accountDefaultCalendar(acct("a", { defaultCalendarId: "b1" }), sources)?.id)
      .toBe("a1");
  });

  it("accountDefaultCalendar never picks a read-only calendar", () => {
    const sources = [
      cal("ro", { accountId: "a", readOnly: true, isDefault: true }),
      cal("rw", { accountId: "a" }),
    ];
    expect(accountDefaultCalendar(acct("a", { defaultCalendarId: "ro" }), sources)?.id)
      .toBe("rw");
  });

  it("resolveDefaultCalendar falls back to the pre-accounts behaviour", () => {
    const sources = [cal("x"), cal("y", { isDefault: true })];
    // no default account → exactly what defaultCalendar says
    expect(resolveDefaultCalendar([acct("acct")], sources)?.id).toBe("y");
    expect(resolveDefaultCalendar([], sources)?.id).toBe("y");
  });

  it("resolveDefaultCalendar lets the default account win", () => {
    const sources = [
      cal("a1", { accountId: "a" }),
      cal("b1", { accountId: "b", isDefault: true }),
    ];
    expect(
      resolveDefaultCalendar(
        [acct("a", { isDefault: true, defaultCalendarId: "a1" }), acct("b")],
        sources,
      )?.id,
    ).toBe("a1");
  });

  it("providerLabel never returns an empty string", () => {
    expect(providerLabel(acct("a", { providerLabel: "Google Calendar" })))
      .toBe("Google Calendar");
    expect(providerLabel(acct("a", { provider: "outlook" }))).toBe("outlook");
    expect(providerLabel({ id: "a", label: "a", provider: "" })).toBe("Calendar");
  });

  it("conferencingLabel resolves an id, and shows an unknown one as itself", () => {
    expect(conferencingLabel(acct("a"))).toBeUndefined();
    expect(conferencingLabel(acct("a", { defaultConferencing: "zoom" }))).toBe("Zoom");
    expect(conferencingLabel(acct("a", { defaultConferencing: "whereby" })))
      .toBe("whereby");
  });

  it("findAccount is undefined for an absent or unknown id", () => {
    expect(findAccount([acct("a")], undefined)).toBeUndefined();
    expect(findAccount([acct("a")], "z")).toBeUndefined();
    expect(findAccount([acct("a")], "a")?.id).toBe("a");
  });
});

describe("account mutations", () => {
  it("setDefaultAccount clears the flag everywhere else", () => {
    registerCalendarAccounts(
      { id: "a", label: "a", provider: "mock", isDefault: true },
      { id: "b", label: "b", provider: "mock" },
    );
    setDefaultAccount("b");
    expect(getCalendarAccounts().map((a) => a.isDefault)).toEqual([false, true]);
  });

  it("setDefaultAccount no-ops for an unknown id", () => {
    registerCalendarAccounts({ id: "a", label: "a", provider: "mock" });
    const listener = vi.fn();
    const off = subscribeCalendarSources(listener);
    setDefaultAccount("ghost");
    off();
    expect(listener).not.toHaveBeenCalled();
  });

  it("setAccountConferencing sets and clears", () => {
    registerCalendarAccounts({ id: "a", label: "a", provider: "mock" });
    setAccountConferencing("a", "zoom");
    expect(getCalendarAccounts()[0].defaultConferencing).toBe("zoom");
    setAccountConferencing("a", undefined);
    expect(getCalendarAccounts()[0].defaultConferencing).toBeUndefined();
  });

  it("setAccountDefaultCalendar refuses a foreign or read-only calendar", () => {
    registerCalendarAccounts({ id: "a", label: "a", provider: "mock" });
    registerCalendarSources(
      cal("a1", { accountId: "a" }),
      cal("ro", { accountId: "a", readOnly: true }),
      cal("b1", { accountId: "b" }),
    );
    setAccountDefaultCalendar("a", "b1");
    expect(getCalendarAccounts()[0].defaultCalendarId).toBeUndefined();
    setAccountDefaultCalendar("a", "ro");
    expect(getCalendarAccounts()[0].defaultCalendarId).toBeUndefined();
    setAccountDefaultCalendar("a", "a1");
    expect(getCalendarAccounts()[0].defaultCalendarId).toBe("a1");
  });

  it("disconnectAccount cascades to its calendars and leaves others alone", () => {
    registerCalendarAccount(
      { id: "a", label: "a", provider: "mock" },
      cal("a1", { accountId: "a" }),
      cal("a2", { accountId: "a" }),
    );
    registerCalendarAccount(
      { id: "b", label: "b", provider: "mock" },
      cal("b1", { accountId: "b" }),
    );
    const removed = disconnectAccount("a");
    expect(removed.sort()).toEqual(["a1", "a2"]);
    expect(getCalendarAccounts().map((a) => a.id)).toEqual(["b"]);
    expect(getCalendarSources().map((s) => s.id)).toEqual(["b1"]);
  });

  it("disconnectAccount is silent for an unknown id", () => {
    const listener = vi.fn();
    const off = subscribeCalendarSources(listener);
    expect(disconnectAccount("ghost")).toEqual([]);
    off();
    expect(listener).not.toHaveBeenCalled();
  });
});
