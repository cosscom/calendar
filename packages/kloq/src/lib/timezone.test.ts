import { describe, expect, it } from "vitest";
import {
  COMMON_ZONES,
  coerceTimeZone,
  describeAuthoredZone,
  formatAuthoredTime,
  formatInstantInZone,
  formatInZone,
  instantFromWallClock,
  isForeignZone,
  isValidTimeZone,
  listAllZones,
  listCommonZones,
  localZone,
  normalizeZoneColumns,
  resolveWallClock,
  sameZone,
  searchZones,
  toMs,
  unzonedInstant,
  wallClockIn,
  zoneAbbr,
  zoneCityLabel,
  zonedDate,
  zoneOffsetLabel,
  zoneOffsetMinutes,
} from "./timezone";

/**
 * Every assertion here pins an ABSOLUTE instant (a UTC ISO string) against a
 * NAMED zone, so nothing depends on the machine's own zone — the same
 * discipline the rest of the suite uses. The two helpers below make that
 * discipline visible at each call site.
 */
const utc = (iso: string) => Date.parse(iso);
const wc = (
  year: number,
  month: number,
  day: number,
  hour = 0,
  minute = 0,
  second = 0,
) => ({ year, month, day, hour, minute, second });

/* DST transitions used throughout, all in 2026:
     America/New_York  spring  Mar  8 02:00 → 03:00   fall  Nov  1 02:00 → 01:00
     Europe/London     spring  Mar 29 01:00 → 02:00   fall  Oct 25 02:00 → 01:00
     Australia/Sydney  spring  Oct  4 02:00 → 03:00   fall  Apr  5 03:00 → 02:00
     Australia/Lord_Howe spring Oct 4 02:00 → 02:30 (a THIRTY-minute jump)   */

describe("wallClockIn", () => {
  it("reads whole-hour zones", () => {
    const t = utc("2026-08-07T12:00:00Z");
    expect(wallClockIn(t, "UTC")).toEqual(wc(2026, 8, 7, 12));
    expect(wallClockIn(t, "Europe/London")).toEqual(wc(2026, 8, 7, 13));
    expect(wallClockIn(t, "America/New_York")).toEqual(wc(2026, 8, 7, 8));
  });

  it("reads half- and quarter-hour zones exactly", () => {
    const t = utc("2026-08-07T12:00:00Z");
    expect(wallClockIn(t, "Asia/Kolkata")).toEqual(wc(2026, 8, 7, 17, 30));
    expect(wallClockIn(t, "Asia/Kathmandu")).toEqual(wc(2026, 8, 7, 17, 45));
    // Chatham is +12:45 in the NZ winter, and already on the NEXT day
    expect(wallClockIn(t, "Pacific/Chatham")).toEqual(wc(2026, 8, 8, 0, 45));
  });

  it("tracks DST rather than assuming a fixed offset", () => {
    expect(wallClockIn(utc("2026-01-15T12:00:00Z"), "Europe/London").hour).toBe(12);
    expect(wallClockIn(utc("2026-07-15T12:00:00Z"), "Europe/London").hour).toBe(13);
    // the southern hemisphere runs the other way round
    expect(wallClockIn(utc("2026-01-15T12:00:00Z"), "Australia/Sydney").hour).toBe(23);
    expect(wallClockIn(utc("2026-07-15T12:00:00Z"), "Australia/Sydney").hour).toBe(22);
  });

  it("crosses the date line in both directions", () => {
    const t = utc("2026-08-07T23:00:00Z");
    expect(wallClockIn(t, "Asia/Tokyo")).toEqual(wc(2026, 8, 8, 8));
    expect(wallClockIn(t, "America/Los_Angeles")).toEqual(wc(2026, 8, 7, 16));
    // +14 and -10 are the far ends of the inhabited line: 24 hours apart
    expect(wallClockIn(t, "Pacific/Kiritimati").day).toBe(8);
    expect(wallClockIn(t, "Pacific/Honolulu").day).toBe(7);
  });

  it("normalises midnight to hour 0, never 24", () => {
    expect(wallClockIn(utc("2026-08-07T00:00:00Z"), "UTC").hour).toBe(0);
    // 15:00Z is exactly midnight in Auckland (UTC+12) in August
    expect(wallClockIn(utc("2026-08-07T12:00:00Z"), "Pacific/Auckland").hour).toBe(0);
  });

  it("keeps seconds and drops milliseconds", () => {
    expect(wallClockIn(utc("2026-08-07T12:34:56.789Z"), "UTC")).toEqual(
      wc(2026, 8, 7, 12, 34, 56),
    );
  });

  it("accepts a Date, a number or a string", () => {
    const iso = "2026-08-07T12:00:00Z";
    const a = wallClockIn(iso, "UTC");
    expect(wallClockIn(new Date(iso), "UTC")).toEqual(a);
    expect(wallClockIn(Date.parse(iso), "UTC")).toEqual(a);
  });
});

describe("zoneOffsetMinutes", () => {
  it("is minutes EAST of UTC — the sign an RFC 3339 offset carries", () => {
    const t = utc("2026-08-07T12:00:00Z");
    expect(zoneOffsetMinutes(t, "UTC")).toBe(0);
    expect(zoneOffsetMinutes(t, "Europe/London")).toBe(60);
    expect(zoneOffsetMinutes(t, "America/Los_Angeles")).toBe(-420);
  });

  it("handles half- and quarter-hour zones without rounding them away", () => {
    const t = utc("2026-08-07T12:00:00Z");
    expect(zoneOffsetMinutes(t, "Asia/Kolkata")).toBe(330);
    expect(zoneOffsetMinutes(t, "Asia/Kathmandu")).toBe(345);
    expect(zoneOffsetMinutes(t, "Pacific/Chatham")).toBe(765); // +12:45
    expect(zoneOffsetMinutes(t, "Australia/Lord_Howe")).toBe(630); // +10:30
  });

  it("moves across a DST boundary", () => {
    expect(zoneOffsetMinutes(utc("2026-01-15T12:00:00Z"), "America/New_York")).toBe(-300);
    expect(zoneOffsetMinutes(utc("2026-07-15T12:00:00Z"), "America/New_York")).toBe(-240);
    expect(zoneOffsetMinutes(utc("2026-01-15T12:00:00Z"), "Australia/Sydney")).toBe(660);
    expect(zoneOffsetMinutes(utc("2026-07-15T12:00:00Z"), "Australia/Sydney")).toBe(600);
  });

  it("flips exactly at the transition instant, not a minute early", () => {
    // London springs forward at 01:00 GMT on 2026-03-29
    expect(zoneOffsetMinutes(utc("2026-03-29T00:59:59Z"), "Europe/London")).toBe(0);
    expect(zoneOffsetMinutes(utc("2026-03-29T01:00:00Z"), "Europe/London")).toBe(60);
  });

  it("labels an offset the way RFC 3339 spells it", () => {
    const t = utc("2026-08-07T12:00:00Z");
    expect(zoneOffsetLabel(t, "Asia/Kathmandu")).toBe("+05:45");
    expect(zoneOffsetLabel(t, "America/Los_Angeles")).toBe("-07:00");
    expect(zoneOffsetLabel(t, "UTC")).toBe("+00:00");
  });
});

describe("instantFromWallClock — the ordinary case", () => {
  it("inverts wallClockIn for every zone shape", () => {
    for (const zone of [
      "UTC",
      "Europe/London",
      "America/New_York",
      "Asia/Kolkata",
      "Asia/Kathmandu",
      "Pacific/Chatham",
      "Australia/Sydney",
      "Pacific/Kiritimati",
      "Pacific/Honolulu",
    ]) {
      for (const iso of [
        "2026-01-15T12:00:00Z",
        "2026-07-15T12:00:00Z",
        "2026-08-07T23:30:00Z",
        "2026-12-31T23:59:00Z",
      ]) {
        const ms = utc(iso);
        expect(instantFromWallClock(wallClockIn(ms, zone), zone)).toBe(ms);
      }
    }
  });

  it("resolves a plain wall time to the right moment", () => {
    // 09:00 in London on 2026-08-07 is 08:00 UTC (BST)
    expect(instantFromWallClock(wc(2026, 8, 7, 9), "Europe/London")).toBe(
      utc("2026-08-07T08:00:00Z"),
    );
    // …and 09:00 UTC on a January day (GMT)
    expect(instantFromWallClock(wc(2026, 1, 15, 9), "Europe/London")).toBe(
      utc("2026-01-15T09:00:00Z"),
    );
    // a quarter-hour zone
    expect(instantFromWallClock(wc(2026, 8, 7, 9), "Asia/Kathmandu")).toBe(
      utc("2026-08-07T03:15:00Z"),
    );
  });

  it("normalises out-of-range parts the way Date.UTC does", () => {
    expect(instantFromWallClock(wc(2026, 8, 7, 24), "UTC")).toBe(
      instantFromWallClock(wc(2026, 8, 8, 0), "UTC"),
    );
    expect(instantFromWallClock(wc(2026, 13, 1), "UTC")).toBe(
      instantFromWallClock(wc(2027, 1, 1), "UTC"),
    );
    expect(instantFromWallClock(wc(2026, 8, 7, 1, 90), "UTC")).toBe(
      instantFromWallClock(wc(2026, 8, 7, 2, 30), "UTC"),
    );
  });

  it("reports NaN for a zone the runtime does not know", () => {
    expect(instantFromWallClock(wc(2026, 8, 7, 9), "Mars/Olympus")).toBeNaN();
  });

  it("calls an ordinary wall time unique", () => {
    expect(resolveWallClock(wc(2026, 8, 7, 9), "Europe/London").kind).toBe("unique");
    // the hour before a spring-forward is still unique
    expect(resolveWallClock(wc(2026, 3, 8, 1, 30), "America/New_York").kind).toBe(
      "unique",
    );
  });
});

describe("instantFromWallClock — the GAP (spring forward)", () => {
  it("recognises a wall time that never happens", () => {
    // New York jumps 02:00 → 03:00 on 2026-03-08: 02:30 does not exist
    expect(resolveWallClock(wc(2026, 3, 8, 2, 30), "America/New_York").kind).toBe(
      "gap",
    );
    // London jumps 01:00 → 02:00 on 2026-03-29
    expect(resolveWallClock(wc(2026, 3, 29, 1, 30), "Europe/London").kind).toBe(
      "gap",
    );
    // Sydney jumps 02:00 → 03:00 on 2026-10-04 (southern hemisphere)
    expect(resolveWallClock(wc(2026, 10, 4, 2, 30), "Australia/Sydney").kind).toBe(
      "gap",
    );
  });

  it("SHIFTS FORWARD past the gap — 02:30 becomes 03:30", () => {
    const t = instantFromWallClock(wc(2026, 3, 8, 2, 30), "America/New_York");
    expect(wallClockIn(t, "America/New_York")).toEqual(wc(2026, 3, 8, 3, 30));
    // i.e. it is exactly the gap's width later than the naive reading
    expect(t).toBe(utc("2026-03-08T07:30:00Z"));
  });

  it("shifts forward in the southern hemisphere too", () => {
    const t = instantFromWallClock(wc(2026, 10, 4, 2, 30), "Australia/Sydney");
    expect(wallClockIn(t, "Australia/Sydney")).toEqual(wc(2026, 10, 4, 3, 30));
  });

  it("shifts by the ACTUAL gap, not by an assumed hour", () => {
    // Lord Howe moves only 30 minutes: 02:00 → 02:30, so 02:15 → 02:45
    expect(resolveWallClock(wc(2026, 10, 4, 2, 15), "Australia/Lord_Howe").kind).toBe(
      "gap",
    );
    const t = instantFromWallClock(wc(2026, 10, 4, 2, 15), "Australia/Lord_Howe");
    expect(wallClockIn(t, "Australia/Lord_Howe")).toEqual(wc(2026, 10, 4, 2, 45));
  });

  it("keeps the minute of the hour when it shifts", () => {
    for (const minute of [1, 15, 30, 45, 59]) {
      const t = instantFromWallClock(
        wc(2026, 3, 8, 2, minute),
        "America/New_York",
      );
      expect(wallClockIn(t, "America/New_York")).toEqual(wc(2026, 3, 8, 3, minute));
    }
  });

  it("can be asked to refuse instead", () => {
    expect(
      instantFromWallClock(wc(2026, 3, 8, 2, 30), "America/New_York", "reject"),
    ).toBeNaN();
  });

  it("reports both candidate instants either side of the gap", () => {
    const r = resolveWallClock(wc(2026, 3, 8, 2, 30), "America/New_York");
    expect(r.earlier).toBe(utc("2026-03-08T06:30:00Z")); // read as EDT
    expect(r.later).toBe(utc("2026-03-08T07:30:00Z")); // read as EST — the pick
    expect(r.instant).toBe(r.later);
  });
});

describe("instantFromWallClock — the OVERLAP (fall back)", () => {
  it("recognises a wall time that happens twice", () => {
    // New York repeats 01:00–02:00 on 2026-11-01
    expect(resolveWallClock(wc(2026, 11, 1, 1, 30), "America/New_York").kind).toBe(
      "overlap",
    );
    // London repeats 01:00–02:00 on 2026-10-25
    expect(resolveWallClock(wc(2026, 10, 25, 1, 30), "Europe/London").kind).toBe(
      "overlap",
    );
    // Sydney repeats 02:00–03:00 on 2026-04-05
    expect(resolveWallClock(wc(2026, 4, 5, 2, 30), "Australia/Sydney").kind).toBe(
      "overlap",
    );
  });

  it("picks the FIRST (earlier) of the two by default", () => {
    const r = resolveWallClock(wc(2026, 11, 1, 1, 30), "America/New_York");
    expect(r.earlier).toBe(utc("2026-11-01T05:30:00Z")); // still EDT
    expect(r.later).toBe(utc("2026-11-01T06:30:00Z")); // now EST
    expect(r.instant).toBe(r.earlier);
    expect(instantFromWallClock(wc(2026, 11, 1, 1, 30), "America/New_York")).toBe(
      r.earlier,
    );
  });

  it("both candidates really do read the same on the wall", () => {
    const r = resolveWallClock(wc(2026, 11, 1, 1, 30), "America/New_York");
    expect(wallClockIn(r.earlier, "America/New_York")).toEqual(wc(2026, 11, 1, 1, 30));
    expect(wallClockIn(r.later, "America/New_York")).toEqual(wc(2026, 11, 1, 1, 30));
    expect(r.later - r.earlier).toBe(3_600_000);
  });

  it("can be asked for the later one, or to refuse", () => {
    const parts = wc(2026, 11, 1, 1, 30);
    const r = resolveWallClock(parts, "America/New_York");
    expect(instantFromWallClock(parts, "America/New_York", "later")).toBe(r.later);
    expect(instantFromWallClock(parts, "America/New_York", "earlier")).toBe(r.earlier);
    expect(instantFromWallClock(parts, "America/New_York", "reject")).toBeNaN();
  });

  it("handles a 30-minute overlap", () => {
    // Lord Howe falls back 02:00 → 01:30 on 2026-04-05
    const r = resolveWallClock(wc(2026, 4, 5, 1, 45), "Australia/Lord_Howe");
    expect(r.kind).toBe("overlap");
    expect(r.later - r.earlier).toBe(1_800_000);
    expect(r.instant).toBe(r.earlier);
  });
});

describe("zonedDate / unzonedInstant — the proxy", () => {
  const zones = [
    "UTC",
    "Europe/London",
    "America/Los_Angeles",
    "Asia/Kolkata",
    "Asia/Kathmandu",
    "Pacific/Chatham",
    "Australia/Sydney",
    "Asia/Tokyo",
  ];

  it("makes a Date whose LOCAL getters read the zone's wall clock", () => {
    const t = utc("2026-08-07T12:00:00Z");
    const tokyo = zonedDate(t, "Asia/Tokyo");
    expect(tokyo.getHours()).toBe(21);
    expect(tokyo.getDate()).toBe(7);
    const chatham = zonedDate(t, "Pacific/Chatham");
    expect(chatham.getHours()).toBe(0);
    expect(chatham.getMinutes()).toBe(45);
    expect(chatham.getDate()).toBe(8); // already tomorrow
  });

  it("round-trips through unzonedInstant, to the second", () => {
    for (const zone of zones) {
      for (const iso of [
        "2026-01-15T12:00:00Z",
        "2026-08-07T23:30:00Z",
        "2026-03-08T09:15:00Z",
        "2026-11-01T06:45:00Z",
      ]) {
        const ms = utc(iso);
        expect(unzonedInstant(zonedDate(ms, zone), zone)).toBe(ms);
      }
    }
  });

  it("is the identity — including milliseconds — for the browser's own zone", () => {
    const ms = utc("2026-08-07T12:00:00.123Z");
    expect(zonedDate(ms, localZone()).getTime()).toBe(ms);
    expect(unzonedInstant(new Date(ms), localZone())).toBe(ms);
  });

  it("survives a DST boundary in the display zone", () => {
    // 06:30Z on the New York spring-forward morning is 01:30 EST; an hour
    // later on the wall it is 03:30 EDT, because 02:30 never happens
    const before = zonedDate(utc("2026-03-08T06:30:00Z"), "America/New_York");
    const after = zonedDate(utc("2026-03-08T07:30:00Z"), "America/New_York");
    expect(before.getHours()).toBe(1);
    expect(after.getHours()).toBe(3);
  });

  it("gives the two halves of a fall-back overlap the same wall clock", () => {
    const first = utc("2026-11-01T05:30:00Z");
    const second = utc("2026-11-01T06:30:00Z");
    const a = zonedDate(first, "America/New_York");
    const b = zonedDate(second, "America/New_York");
    expect(a.getHours()).toBe(1);
    expect(b.getHours()).toBe(1);
    expect(unzonedInstant(a, "America/New_York")).toBe(first);
    if (sameZone("America/New_York", localZone())) {
      // display zone === browser zone: no proxy is built, so no information
      // is lost and the second 01:30 survives as itself
      expect(unzonedInstant(b, "America/New_York")).toBe(second);
    } else {
      // a proxy carries a wall clock and nothing else, so unzoning the second
      // 01:30 lands on the first — the documented cost of representing an
      // overlap as a wall clock at all
      expect(unzonedInstant(b, "America/New_York")).toBe(first);
    }
  });

  it("takes the proxy path for a zone that is never the machine's own", () => {
    // Etc/GMT-14 has no population and no DST; nobody's TZ env var is this,
    // so this assertion exercises the non-identity branch on every machine.
    const zone = "Etc/GMT-14";
    expect(sameZone(zone, localZone())).toBe(false);
    const ms = utc("2026-08-07T12:00:00Z");
    const p = zonedDate(ms, zone);
    expect(p.getHours()).toBe(2);
    expect(p.getDate()).toBe(8);
    expect(unzonedInstant(p, zone)).toBe(ms);
  });

  it("propagates an invalid date rather than inventing one", () => {
    expect(zonedDate(NaN, "Asia/Tokyo").getTime()).toBeNaN();
    expect(unzonedInstant(new Date(NaN), "Asia/Tokyo")).toBeNaN();
  });
});

describe("formatInstantInZone", () => {
  it("writes the offset actually in force at that moment", () => {
    expect(formatInstantInZone(utc("2026-08-07T08:00:00Z"), "Europe/London")).toBe(
      "2026-08-07T09:00:00+01:00",
    );
    expect(formatInstantInZone(utc("2026-01-15T09:00:00Z"), "Europe/London")).toBe(
      "2026-01-15T09:00:00Z",
    );
    expect(formatInstantInZone(utc("2026-08-07T12:00:00Z"), "Asia/Kathmandu")).toBe(
      "2026-08-07T17:45:00+05:45",
    );
    expect(
      formatInstantInZone(utc("2026-08-07T12:00:00Z"), "America/Los_Angeles"),
    ).toBe("2026-08-07T05:00:00-07:00");
  });

  it("round-trips through Date.parse to the same moment", () => {
    for (const zone of ["Europe/London", "Asia/Kolkata", "Pacific/Chatham"]) {
      const ms = utc("2026-08-07T12:00:00Z");
      expect(Date.parse(formatInstantInZone(ms, zone))).toBe(ms);
    }
  });

  it("crosses the date line in the string, not just the offset", () => {
    expect(formatInstantInZone(utc("2026-08-07T23:00:00Z"), "Asia/Tokyo")).toBe(
      "2026-08-08T08:00:00+09:00",
    );
  });
});

describe("labels", () => {
  it("tracks DST in the abbreviation", () => {
    // the exact spelling is ICU-build dependent, so assert the property
    const winter = zoneAbbr(utc("2026-01-15T12:00:00Z"), "Europe/London");
    const summer = zoneAbbr(utc("2026-07-15T12:00:00Z"), "Europe/London");
    expect(winter).not.toBe(summer);
    expect(zoneAbbr(utc("2026-01-15T12:00:00Z"), "America/Los_Angeles")).toBe("PST");
    expect(zoneAbbr(utc("2026-07-15T12:00:00Z"), "America/Los_Angeles")).toBe("PDT");
  });

  it("falls back to the city for a zone with no letter code", () => {
    expect(zoneAbbr(utc("2026-08-07T12:00:00Z"), "Asia/Kolkata")).toMatch(/GMT/);
    expect(zoneAbbr(utc("2026-08-07T12:00:00Z"), "Mars/Olympus")).toBe("Olympus");
  });

  it("prettifies an id into a city", () => {
    expect(zoneCityLabel("America/New_York")).toBe("New York");
    expect(zoneCityLabel("Australia/Lord_Howe")).toBe("Lord Howe");
    expect(zoneCityLabel("UTC")).toBe("UTC");
  });

  it("formats a moment as the zone reads it", () => {
    const t = utc("2026-08-07T12:00:00Z");
    expect(formatInZone(t, "Asia/Kolkata", { hour: "numeric", minute: "2-digit" }, "en-US"))
      .toBe("5:30 PM");
    expect(formatInZone(t, "UTC", { hour: "2-digit", minute: "2-digit", hourCycle: "h23" }, "en-GB"))
      .toBe("12:00");
    expect(formatInZone(NaN, "UTC")).toBe("");
  });
});

describe("zone identity", () => {
  it("validates ids", () => {
    expect(isValidTimeZone("Europe/London")).toBe(true);
    expect(isValidTimeZone("UTC")).toBe(true);
    expect(isValidTimeZone("Mars/Olympus")).toBe(false);
    expect(isValidTimeZone("")).toBe(false);
  });

  it("coerces an unknown id to the fallback rather than throwing", () => {
    expect(coerceTimeZone("Asia/Tokyo", "UTC")).toBe("Asia/Tokyo");
    expect(coerceTimeZone("Mars/Olympus", "UTC")).toBe("UTC");
    expect(coerceTimeZone(undefined, "UTC")).toBe("UTC");
    expect(coerceTimeZone(undefined)).toBe(localZone());
  });

  it("compares zones by id, not by today's offset", () => {
    expect(sameZone("Europe/London", "Europe/London")).toBe(true);
    // these two agree all year and are still different zones
    expect(sameZone("Europe/London", "Europe/Lisbon")).toBe(false);
    expect(sameZone(undefined, undefined)).toBe(true);
  });

  it("reports a real zone for the machine running the suite", () => {
    expect(isValidTimeZone(localZone())).toBe(true);
  });
});

describe("zone lists", () => {
  it("ships a shortlist of real zones covering the awkward offsets", () => {
    const ids = listCommonZones().map((z) => z.id);
    expect(ids).toContain("Asia/Kolkata"); // +5:30
    expect(ids).toContain("Asia/Kathmandu"); // +5:45
    expect(ids).toContain("Pacific/Chatham"); // +12:45
    expect(ids).toContain("Australia/Lord_Howe"); // 30-minute DST
    expect(ids).toContain("Pacific/Kiritimati"); // +14
    for (const id of COMMON_ZONES) expect(isValidTimeZone(id)).toBe(true);
  });

  it("labels a row with its city and region", () => {
    const row = listCommonZones().find((z) => z.id === "America/New_York")!;
    expect(row).toEqual({ id: "America/New_York", label: "New York", region: "America" });
  });

  it("lists every zone the runtime knows, or degrades to the shortlist", () => {
    const all = listAllZones();
    expect(all.length).toBeGreaterThanOrEqual(listCommonZones().length);
    expect(all.some((z) => z.id === "Europe/London")).toBe(true);
  });

  it("searches by city first, then by id", () => {
    const hits = searchZones("york");
    expect(hits[0].id).toBe("America/New_York");
    expect(searchZones("kolk")[0].id).toBe("Asia/Kolkata");
    // an id-only match still lands
    expect(searchZones("australia").every((z) => z.id.startsWith("Australia/"))).toBe(true);
    // underscores and spaces are the same query
    expect(searchZones("lord howe")[0].id).toBe("Australia/Lord_Howe");
    // ICU still lists this one as Asia/Saigon; both spellings have to find it
    expect(searchZones("ho chi minh")[0]?.id).toBe("Asia/Ho_Chi_Minh");
    expect(searchZones("saigon")[0]?.id).toBe("Asia/Ho_Chi_Minh");
    // a browser that reports the old id still reads as the current city
    expect(zoneCityLabel("Asia/Calcutta")).toBe("Kolkata");
    expect(zoneCityLabel("Asia/Katmandu")).toBe("Kathmandu");
    expect(zoneCityLabel("Asia/Saigon")).toBe("Ho Chi Minh City");
    expect(zoneCityLabel("Asia/Ho_Chi_Minh")).toBe("Ho Chi Minh City");
    expect(zoneCityLabel("Europe/Kiev")).toBe("Kyiv");
    expect(zoneCityLabel("America/New_York")).toBe("New York");
    // accents on either side do not matter
    expect(searchZones("São")[0]?.id).toBe("America/Sao_Paulo");
    expect(searchZones("sao paulo")[0]?.id).toBe("America/Sao_Paulo");
    // an abbreviation finds the zones that go by it at some point in the year
    expect(searchZones("pst").map((z) => z.id)).toContain("America/Los_Angeles");
    expect(searchZones("bst").map((z) => z.id)).toContain("Europe/London");
    // a UTC offset, in the spellings people type
    for (const q of ["+5:30", "utc+5:30", "GMT +0530"])
      expect(searchZones(q).map((z) => z.id)).toContain("Asia/Kolkata");
    expect(searchZones("-3").every((z) => z.id !== "Asia/Kolkata")).toBe(true);
    expect(searchZones("lord_howe")[0].id).toBe("Australia/Lord_Howe");
  });

  it("returns the shortlist for an empty query", () => {
    expect(searchZones("   ")).toEqual(listCommonZones());
  });
});

describe("normalizeZoneColumns", () => {
  it("accepts strings and objects, and keeps the order given", () => {
    expect(normalizeZoneColumns(["Asia/Tokyo", { timeZone: "UTC", label: "Zulu" }]))
      .toEqual([{ timeZone: "Asia/Tokyo" }, { timeZone: "UTC", label: "Zulu" }]);
  });

  it("drops unknown zones and duplicates rather than throwing", () => {
    expect(
      normalizeZoneColumns([
        "Asia/Tokyo",
        "Mars/Olympus",
        "Asia/Tokyo",
        { timeZone: "Nowhere" },
      ]),
    ).toEqual([{ timeZone: "Asia/Tokyo" }]);
  });

  it("is empty for nothing", () => {
    expect(normalizeZoneColumns(undefined)).toEqual([]);
    expect(normalizeZoneColumns([])).toEqual([]);
  });
});

describe("per-event zone", () => {
  it("is foreign only when it disagrees with the display zone", () => {
    expect(isForeignZone("Europe/London", "Europe/London")).toBe(false);
    expect(isForeignZone("Europe/London", "Asia/Tokyo")).toBe(true);
    expect(isForeignZone(undefined, "Asia/Tokyo")).toBe(false);
    expect(isForeignZone("Mars/Olympus", "Asia/Tokyo")).toBe(false);
  });

  it("formats the event's own clock", () => {
    const t = utc("2026-08-07T08:00:00Z");
    expect(formatAuthoredTime(t, "Europe/London", { locale: "en-US" })).toBe("9:00 AM");
    expect(
      formatAuthoredTime(t, "Europe/London", { locale: "en-US", hour12: false }),
    ).toMatch(/^0?9:00$/);
  });

  it("describes the authored zone, or says nothing when there's nothing to say", () => {
    const start = utc("2026-08-07T08:00:00Z");
    const end = utc("2026-08-07T09:00:00Z");
    const text = describeAuthoredZone(start, end, "Europe/London", "Asia/Tokyo", {
      locale: "en-US",
    });
    expect(text).toMatch(/^9:00 AM – 10:00 AM /);
    expect(text).toMatch(/London$/);
    expect(describeAuthoredZone(start, end, "Asia/Tokyo", "Asia/Tokyo")).toBe("");
    expect(describeAuthoredZone(start, end, undefined, "Asia/Tokyo")).toBe("");
  });
});

describe("toMs", () => {
  it("reads every instant shape", () => {
    const ms = utc("2026-08-07T12:00:00Z");
    expect(toMs(ms)).toBe(ms);
    expect(toMs(new Date(ms))).toBe(ms);
    expect(toMs("2026-08-07T12:00:00Z")).toBe(ms);
    expect(toMs("nonsense")).toBeNaN();
  });
});
