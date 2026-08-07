import { afterEach, describe, expect, it, vi } from "vitest";
import { createSettings } from "./calendar-config";
import {
  displayDate,
  displayNow,
  eventZoneNote,
  formatInstant,
  hasForeignZone,
  instantAt,
  instantPlus,
  resolveView,
  wallMinutesBetween,
  type CalEvent,
} from "./calendar-types";
import { localZone, wallClockIn } from "./timezone";

/**
 * The display zone — "travel to time zone".
 *
 * Every assertion names its zones explicitly and pins absolute UTC instants,
 * so nothing here depends on the machine's own zone. Where a test genuinely
 * has to talk about the browser's zone it uses `localZone()` rather than
 * assuming one.
 *
 * `Etc/GMT-14` (which is UTC+14 — the POSIX sign convention is inverted) is
 * used wherever a test needs a zone that is definitely NOT the machine's:
 * nobody's `TZ` is set to it, and it has no DST to complicate the reading.
 */
const NEVER_LOCAL = "Etc/GMT-14";
const utc = (iso: string) => Date.parse(iso);

afterEach(() => vi.useRealTimers());

describe("createSettings — zone resolution", () => {
  it("defaults to the browser's zone and asks nothing of the helpers", () => {
    const g = createSettings();
    expect(g.timeZone).toBe(localZone());
    // `undefined` is the value every zone-aware helper reads as "browser"
    expect(g.displayZone).toBeUndefined();
    expect(g.isLocalZone).toBe(true);
    expect(g.hasDisplayZone).toBe(false);
    expect(g.timeZones).toEqual([]);
  });

  it("resolves a display zone the host asked for", () => {
    const g = createSettings({ displayTimeZone: NEVER_LOCAL });
    expect(g.timeZone).toBe(NEVER_LOCAL);
    expect(g.displayZone).toBe(NEVER_LOCAL);
    expect(g.isLocalZone).toBe(false);
    expect(g.hasDisplayZone).toBe(true);
  });

  it("collapses a display zone that IS the browser's back to the fast path", () => {
    const g = createSettings({ displayTimeZone: localZone() });
    expect(g.timeZone).toBe(localZone());
    expect(g.displayZone).toBeUndefined(); // nothing to convert
    expect(g.isLocalZone).toBe(true);
    // …but the host DID ask, so the corner label still renders
    expect(g.hasDisplayZone).toBe(true);
  });

  it("falls back rather than throwing on an id the runtime doesn't know", () => {
    const g = createSettings({ displayTimeZone: "Mars/Olympus" });
    expect(g.timeZone).toBe(localZone());
    expect(g.displayZone).toBeUndefined();
    expect(g.hasDisplayZone).toBe(false);
  });

  it("normalises the extra gutter columns", () => {
    const g = createSettings({
      timeZones: ["Asia/Tokyo", { timeZone: "UTC", label: "Zulu" }, "Mars/Olympus", "Asia/Tokyo"],
    });
    expect(g.timeZones).toEqual([
      { timeZone: "Asia/Tokyo" },
      { timeZone: "UTC", label: "Zulu" },
    ]);
  });

  it("converts in both directions through the settings object", () => {
    const g = createSettings({ displayTimeZone: NEVER_LOCAL });
    const ms = utc("2026-08-07T12:00:00Z");
    const d = g.toDisplay(ms);
    expect(d.getHours()).toBe(2);
    expect(d.getDate()).toBe(8);
    expect(g.fromDisplay(d)).toBe(ms);
  });

  it("converts to a plain Date with no display zone", () => {
    const g = createSettings();
    const ms = utc("2026-08-07T12:00:00.500Z");
    expect(g.toDisplay(ms).getTime()).toBe(ms); // milliseconds survive
    expect(g.fromDisplay(new Date(ms))).toBe(ms);
  });

  it("reads now on the display zone's clock", () => {
    vi.useFakeTimers().setSystemTime(utc("2026-08-07T20:00:00Z"));
    const g = createSettings({ displayTimeZone: "Asia/Tokyo" });
    const now = g.displayNow();
    expect(now.getHours()).toBe(5);
    expect(now.getDate()).toBe(8); // already tomorrow in Tokyo
  });

  it("labels the display zone", () => {
    const g = createSettings({ displayTimeZone: "America/Los_Angeles" });
    expect(g.zoneLabel(utc("2026-01-15T12:00:00Z"))).toBe("PST");
    expect(g.zoneLabel(utc("2026-07-15T12:00:00Z"))).toBe("PDT");
  });

  it("leaves every other setting exactly as it was", () => {
    const bare = createSettings();
    const zoned = createSettings({ displayTimeZone: NEVER_LOCAL });
    expect(zoned.hourHeight).toBe(bare.hourHeight);
    expect(zoned.canvasHeight).toBe(bare.canvasHeight);
    expect(zoned.minutesToPx(540)).toBe(bare.minutesToPx(540));
    expect(zoned.formatMinutes(540)).toBe(bare.formatMinutes(540));
  });
});

describe("displayDate / displayNow", () => {
  it("is a plain Date with no zone", () => {
    const ms = utc("2026-08-07T12:00:00.250Z");
    expect(displayDate(ms).getTime()).toBe(ms);
  });

  it("reads the zone's wall clock with one", () => {
    const d = displayDate(utc("2026-08-07T12:00:00Z"), "Asia/Kathmandu");
    expect(d.getHours()).toBe(17);
    expect(d.getMinutes()).toBe(45);
  });

  it("reads now in the zone", () => {
    vi.useFakeTimers().setSystemTime(utc("2026-08-07T20:00:00Z"));
    expect(displayNow("Asia/Tokyo").getDate()).toBe(8);
    expect(displayNow("America/Los_Angeles").getDate()).toBe(7);
  });
});

describe("resolveView — which column is today", () => {
  /* The columns themselves are calendar days: `date` is read for its
     wall-clock Y/M/D and never converted, so "the week of 7 August" is the
     same seven columns in every zone. Only `todayIndex` is a clock question. */
  const anchor = new Date(2026, 7, 7); // Friday 7 August 2026, local

  it("keeps the same columns whatever the zone", () => {
    const a = resolveView("week", 1, anchor);
    const b = resolveView("week", 1, anchor, { timeZone: "Pacific/Kiritimati" });
    expect(b.days.map((d) => d.getDate())).toEqual(a.days.map((d) => d.getDate()));
    expect(a.days[0].getDate()).toBe(3); // Monday
    expect(a.days.length).toBe(7);
  });

  it("moves today to the zone's day", () => {
    // 20:00Z on Friday the 7th: already Saturday the 8th in Tokyo
    vi.useFakeTimers().setSystemTime(utc("2026-08-07T20:00:00Z"));
    expect(resolveView("week", 1, anchor, { timeZone: "Europe/London" }).todayIndex).toBe(4);
    expect(resolveView("week", 1, anchor, { timeZone: "Asia/Tokyo" }).todayIndex).toBe(5);
    // …and still Friday in Los Angeles
    expect(
      resolveView("week", 1, anchor, { timeZone: "America/Los_Angeles" }).todayIndex,
    ).toBe(4);
  });

  it("reports -1 when the zone's today is off screen", () => {
    vi.useFakeTimers().setSystemTime(utc("2026-08-09T13:00:00Z"));
    // Sunday the 9th in London — the last column; already Monday the 10th in
    // Kiritimati (+14), which this week does not contain
    expect(resolveView("week", 1, anchor, { timeZone: "Europe/London" }).todayIndex).toBe(6);
    expect(
      resolveView("week", 1, anchor, { timeZone: "Pacific/Kiritimati" }).todayIndex,
    ).toBe(-1);
  });
});

describe("instant helpers — the optional trailing zone", () => {
  const view = { days: [new Date(2026, 7, 7)] };

  it("is byte-identical to the old output when the zone is omitted", () => {
    expect(instantAt(view, 0, 540, undefined)).toBe(instantAt(view, 0, 540));
    expect(instantPlus("2026-08-07T09:00:00Z", 60, undefined)).toBe(
      instantPlus("2026-08-07T09:00:00Z", 60),
    );
    expect(formatInstant(new Date(2026, 7, 7, 9), undefined)).toBe(
      formatInstant(new Date(2026, 7, 7, 9)),
    );
  });

  it("materialises a column + minute in the display zone", () => {
    // 09:00 on 7 August, read as Tokyo — 00:00 UTC
    const i = instantAt(view, 0, 540, "Asia/Tokyo");
    expect(i).toBe("2026-08-07T09:00:00+09:00");
    expect(Date.parse(i)).toBe(utc("2026-08-07T00:00:00Z"));
  });

  it("writes the offset in force on that date, not a fixed one", () => {
    const winter = { days: [new Date(2026, 0, 15)] };
    const summer = { days: [new Date(2026, 6, 15)] };
    expect(instantAt(winter, 0, 540, "Europe/London")).toBe("2026-01-15T09:00:00Z");
    expect(instantAt(summer, 0, 540, "Europe/London")).toBe("2026-07-15T09:00:00+01:00");
  });

  it("steps a duration on the display zone's wall clock", () => {
    // 23:30 Tokyo + 60 minutes is 00:30 the next Tokyo day
    const start = instantAt(view, 0, 23 * 60 + 30, "Asia/Tokyo");
    expect(instantPlus(start, 60, "Asia/Tokyo")).toBe("2026-08-08T00:30:00+09:00");
  });

  it("skips a spring-forward gap exactly once", () => {
    // New York jumps 02:00 → 03:00 on 2026-03-08. A 1h event dragged to
    // 01:30 must still be 1h long, and must not swallow the gap twice.
    const day = { days: [new Date(2026, 2, 8)] };
    const start = instantAt(day, 0, 90, "America/New_York"); // 01:30 EST
    const end = instantPlus(start, 60, "America/New_York");
    expect(wallClockIn(Date.parse(start), "America/New_York").hour).toBe(1);
    expect(wallClockIn(Date.parse(end), "America/New_York").hour).toBe(3); // 03:30
    expect(Date.parse(end) - Date.parse(start)).toBe(3_600_000);
  });

  it("normalises a nonexistent wall time forward", () => {
    const day = { days: [new Date(2026, 2, 8)] };
    // 02:30 does not exist in New York that morning
    const i = instantAt(day, 0, 150, "America/New_York");
    expect(wallClockIn(Date.parse(i), "America/New_York")).toMatchObject({
      hour: 3,
      minute: 30,
    });
  });
});

describe("wallMinutesBetween — whose wall", () => {
  it("is unchanged with no zone", () => {
    const a = "2026-08-07T09:00:00Z";
    const b = "2026-08-07T10:30:00Z";
    expect(wallMinutesBetween(a, b, undefined)).toBe(wallMinutesBetween(a, b));
  });

  it("counts wall-clock minutes, not elapsed ones, across a change", () => {
    // 01:00 EST → 04:00 EDT on the spring-forward morning: 3 hours on the
    // wall, only 2 hours of real time
    const a = "2026-03-08T06:00:00Z";
    const b = "2026-03-08T08:00:00Z";
    expect(wallMinutesBetween(a, b, "America/New_York")).toBe(180);
    expect(Date.parse(b) - Date.parse(a)).toBe(2 * 3_600_000);
  });

  it("gives a different answer in a zone that isn't changing that day", () => {
    const a = "2026-03-08T06:00:00Z";
    const b = "2026-03-08T08:00:00Z";
    expect(wallMinutesBetween(a, b, "Asia/Tokyo")).toBe(120);
  });

  it("handles a half-hour zone without dropping the half hour", () => {
    expect(
      wallMinutesBetween("2026-08-07T09:00:00Z", "2026-08-07T10:00:00Z", "Asia/Kolkata"),
    ).toBe(60);
  });
});

describe("CalEvent.timeZone — the authored zone", () => {
  const timed = (timeZone?: string): CalEvent => ({
    id: "e",
    title: "Standup",
    color: "blue",
    start: "2026-08-07T08:00:00Z",
    end: "2026-08-07T09:00:00Z",
    ...(timeZone ? { timeZone } : {}),
  });

  it("is foreign only when it disagrees with the display zone", () => {
    expect(hasForeignZone(timed("Europe/London"), "Asia/Tokyo")).toBe(true);
    expect(hasForeignZone(timed("Europe/London"), "Europe/London")).toBe(false);
    expect(hasForeignZone(timed(), "Asia/Tokyo")).toBe(false);
    expect(hasForeignZone(timed("Mars/Olympus"), "Asia/Tokyo")).toBe(false);
  });

  it("never annotates an all-day event — a calendar day has no zone", () => {
    const allDay: CalEvent = {
      id: "a",
      title: "OOO",
      color: "amber",
      allDay: true,
      start: "2026-08-07",
      end: "2026-08-08",
      timeZone: "Europe/London",
    };
    expect(hasForeignZone(allDay, "Asia/Tokyo")).toBe(false);
    expect(eventZoneNote(allDay, "Asia/Tokyo")).toBe("");
  });

  it("renders the event's own clock, not the display zone's", () => {
    // the instants say 17:00 in Tokyo; the note says what London agreed to
    const note = eventZoneNote(timed("Europe/London"), "Asia/Tokyo", {
      locale: "en-US",
    });
    expect(note).toMatch(/^9:00 AM – 10:00 AM /);
    expect(note).toMatch(/London$/);
  });

  it("says nothing when there is nothing to say", () => {
    expect(eventZoneNote(timed(), "Asia/Tokyo")).toBe("");
    expect(eventZoneNote(timed("Asia/Tokyo"), "Asia/Tokyo")).toBe("");
  });

  it("survives a display-zone change — it is provenance, not placement", () => {
    const e = timed("Europe/London");
    for (const zone of ["Asia/Tokyo", "America/Los_Angeles", "Pacific/Chatham"]) {
      expect(eventZoneNote(e, zone, { locale: "en-US" })).toMatch(/^9:00 AM – 10:00 AM /);
    }
  });
});
