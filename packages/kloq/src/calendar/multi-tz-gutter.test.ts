import { describe, expect, it } from "vitest";
import {
  GUTTER_WIDTH,
  formatZoneTime,
  hasFractionalOffset,
  multiZoneGutterWidth,
  zoneAbbr,
  zoneTimeAt,
} from "./multi-tz-gutter";
import { gutterDateFor } from "./time-gutter";

/**
 * These assertions pin absolute UTC instants against named IANA zones, so
 * they hold regardless of the machine's own zone — the same discipline the
 * rest of the suite uses.
 */
const utc = (iso: string) => new Date(iso);

describe("zoneTimeAt", () => {
  it("reads whole-hour zones", () => {
    // 2026-08-07T12:00Z — London is on BST (+1) in August
    expect(zoneTimeAt(utc("2026-08-07T12:00:00Z"), "Europe/London")).toEqual({
      hour: 13,
      minute: 0,
    });
    expect(zoneTimeAt(utc("2026-08-07T12:00:00Z"), "UTC")).toEqual({
      hour: 12,
      minute: 0,
    });
  });

  it("reads half- and quarter-hour zones exactly", () => {
    const t = utc("2026-08-07T12:00:00Z");
    expect(zoneTimeAt(t, "Asia/Kolkata")).toEqual({ hour: 17, minute: 30 });
    expect(zoneTimeAt(t, "Asia/Kathmandu")).toEqual({ hour: 17, minute: 45 });
    // Chatham is +12:45 in NZ winter (August)
    expect(zoneTimeAt(t, "Pacific/Chatham")).toEqual({ hour: 0, minute: 45 });
  });

  it("tracks DST rather than assuming a fixed offset", () => {
    // London: GMT in January, BST in July — same clock time UTC
    expect(zoneTimeAt(utc("2026-01-15T12:00:00Z"), "Europe/London").hour).toBe(12);
    expect(zoneTimeAt(utc("2026-07-15T12:00:00Z"), "Europe/London").hour).toBe(13);

    // Southern hemisphere runs the other way
    expect(zoneTimeAt(utc("2026-01-15T12:00:00Z"), "Australia/Sydney").hour).toBe(23);
    expect(zoneTimeAt(utc("2026-07-15T12:00:00Z"), "Australia/Sydney").hour).toBe(22);
  });

  it("normalises midnight to hour 0, never 24", () => {
    expect(zoneTimeAt(utc("2026-08-07T00:00:00Z"), "UTC")).toEqual({
      hour: 0,
      minute: 0,
    });
  });

  it("wraps across the date line without going negative", () => {
    const t = utc("2026-08-07T23:00:00Z");
    expect(zoneTimeAt(t, "Asia/Tokyo").hour).toBe(8); // next day, +9
    expect(zoneTimeAt(t, "America/Los_Angeles").hour).toBe(16); // same day, -7
  });
});

describe("zoneAbbr", () => {
  it("returns a different label in and out of DST", () => {
    // The exact string is ICU-build dependent — Node renders British summer
    // time as "GMT+1" where browsers often say "BST" — so assert the
    // property that matters (it tracks DST) rather than the spelling.
    const winter = zoneAbbr(utc("2026-01-15T12:00:00Z"), "Europe/London");
    const summer = zoneAbbr(utc("2026-07-15T12:00:00Z"), "Europe/London");
    expect(winter).not.toBe(summer);
    expect(winter).toBe("GMT");
  });

  it("uses the letter code where ICU has one", () => {
    expect(zoneAbbr(utc("2026-01-15T12:00:00Z"), "America/Los_Angeles")).toBe("PST");
    expect(zoneAbbr(utc("2026-07-15T12:00:00Z"), "America/Los_Angeles")).toBe("PDT");
  });

  it("falls back to a GMT offset for zones with no letter code", () => {
    expect(zoneAbbr(utc("2026-08-07T12:00:00Z"), "Asia/Kolkata")).toMatch(/GMT/);
  });
});

describe("hasFractionalOffset", () => {
  it("is false for a zone aligned to the local minute", () => {
    const t = utc("2026-08-07T12:00:00Z");
    // Whichever zone the machine is in, a zone sharing its minute is aligned.
    const localMinute = t.getMinutes();
    const aligned = zoneTimeAt(t, "UTC").minute === localMinute;
    expect(hasFractionalOffset(t, "UTC")).toBe(!aligned);
  });

  it("detects a zone offset by a fraction of an hour relative to local", () => {
    const t = utc("2026-08-07T12:00:00Z");
    const kolkata = zoneTimeAt(t, "Asia/Kolkata").minute;
    expect(hasFractionalOffset(t, "Asia/Kolkata")).toBe(
      kolkata !== t.getMinutes(),
    );
  });
});

describe("formatZoneTime", () => {
  it("omits :00 minutes so a whole-hour column stays quiet", () => {
    expect(formatZoneTime(9, 0, true)).toBe("9 AM");
    expect(formatZoneTime(9, 0, false)).toBe("09");
  });

  it("shows minutes when the zone is offset fractionally", () => {
    expect(formatZoneTime(17, 30, true)).toBe("5:30 PM");
    expect(formatZoneTime(17, 45, false)).toBe("17:45");
  });

  it("renders the 12-hour boundaries the way a calendar does", () => {
    expect(formatZoneTime(0, 0, true)).toBe("12 AM");
    expect(formatZoneTime(12, 0, true)).toBe("12 PM");
    expect(formatZoneTime(0, 45, true)).toBe("12:45 AM");
    expect(formatZoneTime(23, 0, true)).toBe("11 PM");
  });

  it("zero-pads 24-hour labels", () => {
    expect(formatZoneTime(0, 0, false)).toBe("00");
    expect(formatZoneTime(7, 5, false)).toBe("07:05");
  });
});

/* ── the gutter's represented day, and its width ────────────────────────
   One hour axis serves every visible column, so a second time zone has to
   pick ONE day's offsets. These two helpers are that choice and its
   consequence, and they are pure so the week-of-a-changeover case can be
   asserted without rendering. */

describe("gutterDateFor", () => {
  const week = Array.from({ length: 7 }, (_, i) => new Date(2026, 7, 3 + i));

  it("speaks for today when today is on screen", () => {
    expect(gutterDateFor(week, 4)).toBe(week[4]);
  });

  it("falls back to the first column when today is elsewhere", () => {
    expect(gutterDateFor(week, -1)).toBe(week[0]);
  });

  it("ignores a today index the view cannot contain", () => {
    expect(gutterDateFor(week, 99)).toBe(week[0]);
  });

  it("has nothing to say about an empty view", () => {
    expect(gutterDateFor([], 0)).toBeUndefined();
    expect(gutterDateFor(undefined, 0)).toBeUndefined();
  });
});

describe("hasFractionalOffset — relative to the axis", () => {
  const t = utc("2026-08-07T12:00:00Z");

  it("is about the offset from the axis, not from UTC", () => {
    // against a UTC axis, Kolkata's rows land on :30
    expect(hasFractionalOffset(t, "Asia/Kolkata", "UTC")).toBe(true);
    // against a Kolkata axis they land on the hour, and Tokyo's don't
    expect(hasFractionalOffset(t, "Asia/Kolkata", "Asia/Kolkata")).toBe(false);
    expect(hasFractionalOffset(t, "Asia/Tokyo", "Asia/Kolkata")).toBe(true);
  });

  it("is false for whole-hour neighbours", () => {
    expect(hasFractionalOffset(t, "Europe/London", "UTC")).toBe(false);
    expect(hasFractionalOffset(t, "America/Los_Angeles", "Asia/Tokyo")).toBe(false);
  });

  it("catches the quarter-hour zones", () => {
    expect(hasFractionalOffset(t, "Asia/Kathmandu", "UTC")).toBe(true);
    expect(hasFractionalOffset(t, "Pacific/Chatham", "UTC")).toBe(true);
  });

  it("defaults to the browser's own zone", () => {
    const localOffset = -new Date(t).getTimezoneOffset();
    expect(hasFractionalOffset(t, "UTC")).toBe(localOffset % 60 !== 0);
  });
});

describe("multiZoneGutterWidth", () => {
  const t = utc("2026-08-07T12:00:00Z");

  it("is the plain gutter with no extra columns", () => {
    expect(multiZoneGutterWidth([], t, "UTC")).toBe(GUTTER_WIDTH);
  });

  it("gives a whole-hour column the narrow slot", () => {
    expect(multiZoneGutterWidth([{ timeZone: "Asia/Tokyo" }], t, "UTC")).toBe(
      GUTTER_WIDTH + 46,
    );
  });

  it("gives a fractional column room for '12:45 AM'", () => {
    expect(multiZoneGutterWidth([{ timeZone: "Asia/Kathmandu" }], t, "UTC")).toBe(
      GUTTER_WIDTH + 62,
    );
  });

  it("adds up across columns", () => {
    expect(
      multiZoneGutterWidth(
        [{ timeZone: "Asia/Tokyo" }, { timeZone: "Asia/Kolkata" }],
        t,
        "UTC",
      ),
    ).toBe(GUTTER_WIDTH + 46 + 62);
  });
});

describe("the represented day is what makes a changeover week right", () => {
  /* London springs forward on 2026-03-29. A week view Mon 23 – Sun 29 March
     contains the change: measured on the Monday, 09:00 UTC-axis reads 09:00
     in London; measured on the Sunday it reads 10:00. Before the gutter
     carried a date it used *today* for both. */
  const londonHourAt = (dayIso: string, hour: number) => {
    const instant = Date.parse(`${dayIso}T${String(hour).padStart(2, "0")}:00:00Z`);
    return zoneTimeAt(instant, "Europe/London").hour;
  };

  it("reads GMT before the change and BST after it", () => {
    expect(londonHourAt("2026-03-23", 9)).toBe(9);
    expect(londonHourAt("2026-03-29", 9)).toBe(10);
  });
});
