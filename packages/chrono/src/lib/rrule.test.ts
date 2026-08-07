import { describe, expect, it } from "vitest";
import {
  DEFAULT_DESCRIBE_OPTIONS,
  describeRRule,
  endOf,
  isExpressible,
  nthWeekdayOfMonth,
  parseRRule,
  presetIdFor,
  presetsFor,
  serializeRRule,
  untilFromDate,
  untilToDate,
  weekdayCodeOf,
  withEnd,
  type RRuleParts,
} from "./rrule";

/**
 * Every date here is built with the local `Date(y, m, d)` constructor and
 * every `UNTIL` assertion reads literal calendar fields, so the suite is
 * timezone-agnostic by construction — same as `ics.test.ts` and friends.
 */

/** Parse, asserting success, so tests can dot into the result. */
const parsed = (rule: string): RRuleParts => {
  const parts = parseRRule(rule);
  expect(parts, `expected ${rule} to parse`).not.toBeNull();
  return parts as RRuleParts;
};

/** parse → serialise, the normalisation under test in the round-trip table. */
const normalise = (rule: string) => serializeRRule(parsed(rule));

describe("parseRRule — the happy path", () => {
  it("parses a bare FREQ", () => {
    expect(parseRRule("FREQ=WEEKLY")).toEqual({ freq: "WEEKLY" });
  });

  it("accepts the RRULE: prefix", () => {
    expect(parseRRule("RRULE:FREQ=DAILY")).toEqual({ freq: "DAILY" });
  });

  it("accepts lowercase, mixed case, and surrounding whitespace", () => {
    expect(parseRRule("  rrule:freq=weekly;byday=mo,we  ")).toEqual({
      freq: "WEEKLY",
      byDay: [{ weekday: "MO" }, { weekday: "WE" }],
    });
  });

  it("tolerates a trailing semicolon", () => {
    expect(parseRRule("FREQ=MONTHLY;")).toEqual({ freq: "MONTHLY" });
  });

  it("keeps INTERVAL as a number", () => {
    expect(parsed("FREQ=WEEKLY;INTERVAL=3").interval).toBe(3);
  });

  it("parses ordinal BYDAY in both signs", () => {
    expect(parsed("FREQ=MONTHLY;BYDAY=2MO").byDay).toEqual([
      { weekday: "MO", ordinal: 2 },
    ]);
    expect(parsed("FREQ=MONTHLY;BYDAY=-1FR").byDay).toEqual([
      { weekday: "FR", ordinal: -1 },
    ]);
    expect(parsed("FREQ=MONTHLY;BYDAY=+3TU").byDay).toEqual([
      { weekday: "TU", ordinal: 3 },
    ]);
  });

  it("parses the numeric BY* lists", () => {
    const parts = parsed(
      "FREQ=YEARLY;BYMONTH=1,6,12;BYMONTHDAY=1,-1;BYSETPOS=-1",
    );
    expect(parts.byMonth).toEqual([1, 6, 12]);
    expect(parts.byMonthDay).toEqual([1, -1]);
    expect(parts.bySetPos).toEqual([-1]);
  });

  it("parses COUNT and WKST", () => {
    const parts = parsed("FREQ=WEEKLY;COUNT=10;WKST=SU");
    expect(parts.count).toBe(10);
    expect(parts.wkst).toBe("SU");
  });

  it("preserves unmodelled properties instead of dropping them", () => {
    const parts = parsed("FREQ=DAILY;BYHOUR=9;X-THING=1");
    expect(parts.extra).toEqual([
      { name: "BYHOUR", value: "9" },
      { name: "X-THING", value: "1" },
    ]);
  });
});

describe("parseRRule — UNTIL forms", () => {
  it("parses the date-only form", () => {
    expect(parsed("FREQ=DAILY;UNTIL=20261212").until).toEqual({
      year: 2026,
      month: 12,
      day: 12,
    });
  });

  it("parses the UTC date-time form", () => {
    expect(parsed("FREQ=DAILY;UNTIL=20261212T235959Z").until).toEqual({
      year: 2026,
      month: 12,
      day: 12,
      time: { hour: 23, minute: 59, second: 59 },
      utc: true,
    });
  });

  it("parses the date-time form without a zone", () => {
    expect(parsed("FREQ=DAILY;UNTIL=20261212T090000").until).toEqual({
      year: 2026,
      month: 12,
      day: 12,
      time: { hour: 9, minute: 0, second: 0 },
    });
  });

  it("round-trips each form byte-for-byte", () => {
    for (const value of [
      "20261212",
      "20261212T090000",
      "20261212T235959Z",
    ]) {
      expect(normalise(`FREQ=DAILY;UNTIL=${value}`)).toBe(
        `FREQ=DAILY;UNTIL=${value}`,
      );
    }
  });

  it("accepts a leap day in a leap year and rejects it otherwise", () => {
    expect(parseRRule("FREQ=YEARLY;UNTIL=20240229")).not.toBeNull();
    expect(parseRRule("FREQ=YEARLY;UNTIL=20250229")).toBeNull();
  });

  it("rejects impossible dates and times", () => {
    for (const value of [
      "20261301",
      "20261200",
      "20261132",
      "2026121",
      "20261212T240000Z",
      "20261212T236000Z",
      "20261212T09Z",
      "20261212Z",
    ]) {
      expect(parseRRule(`FREQ=DAILY;UNTIL=${value}`), value).toBeNull();
    }
  });
});

describe("parseRRule — malformed input returns null, never throws", () => {
  const bad = [
    ["empty string", ""],
    ["whitespace only", "   "],
    ["prefix only", "RRULE:"],
    ["missing FREQ", "INTERVAL=2;BYDAY=MO"],
    ["bad FREQ", "FREQ=FORTNIGHTLY"],
    ["sub-daily FREQ we do not support", "FREQ=HOURLY"],
    ["garbage", "not a rule at all"],
    ["no value separator", "FREQ"],
    ["empty property name", "=WEEKLY"],
    ["empty BYDAY", "FREQ=WEEKLY;BYDAY="],
    ["bad BYDAY code", "FREQ=WEEKLY;BYDAY=XX"],
    ["bad BYDAY code among good ones", "FREQ=WEEKLY;BYDAY=MO,XX"],
    ["zero BYDAY ordinal", "FREQ=MONTHLY;BYDAY=0MO"],
    ["non-numeric INTERVAL", "FREQ=DAILY;INTERVAL=two"],
    ["fractional INTERVAL", "FREQ=DAILY;INTERVAL=1.5"],
    ["zero INTERVAL", "FREQ=DAILY;INTERVAL=0"],
    ["negative INTERVAL", "FREQ=DAILY;INTERVAL=-1"],
    ["zero COUNT", "FREQ=DAILY;COUNT=0"],
    ["non-numeric COUNT", "FREQ=DAILY;COUNT=many"],
    ["BYMONTH out of range", "FREQ=YEARLY;BYMONTH=13"],
    ["BYMONTH zero", "FREQ=YEARLY;BYMONTH=0"],
    ["BYMONTHDAY zero", "FREQ=MONTHLY;BYMONTHDAY=0"],
    ["BYMONTHDAY out of range", "FREQ=MONTHLY;BYMONTHDAY=32"],
    ["BYSETPOS zero", "FREQ=MONTHLY;BYDAY=MO;BYSETPOS=0"],
    ["malformed UNTIL", "FREQ=DAILY;UNTIL=next tuesday"],
    ["COUNT and UNTIL together", "FREQ=DAILY;COUNT=5;UNTIL=20261212"],
    ["duplicated property", "FREQ=DAILY;FREQ=WEEKLY"],
    ["empty extra value", "FREQ=DAILY;BYHOUR="],
  ] as const;

  for (const [label, rule] of bad) {
    it(`returns null for ${label}`, () => {
      expect(parseRRule(rule)).toBeNull();
    });
  }

  it("never throws, whatever it is handed", () => {
    for (const [, rule] of bad) {
      expect(() => parseRRule(rule)).not.toThrow();
    }
    // Values a JS caller can produce even though the signature says string.
    for (const junk of [null, undefined, 42, {}, []]) {
      expect(() =>
        parseRRule(junk as unknown as string),
      ).not.toThrow();
      expect(parseRRule(junk as unknown as string)).toBeNull();
    }
  });
});

describe("serializeRRule", () => {
  it("omits INTERVAL=1 and WKST=MO", () => {
    expect(
      serializeRRule({ freq: "WEEKLY", interval: 1, wkst: "MO" }),
    ).toBe("FREQ=WEEKLY");
  });

  it("emits properties in a stable conventional order", () => {
    const parts: RRuleParts = {
      freq: "YEARLY",
      count: 3,
      bySetPos: [-1],
      byDay: [{ weekday: "MO" }],
      byMonthDay: [15],
      byMonth: [6],
      wkst: "SU",
      interval: 2,
    };
    expect(serializeRRule(parts)).toBe(
      "FREQ=YEARLY;INTERVAL=2;WKST=SU;BYMONTH=6;BYMONTHDAY=15;BYDAY=MO;BYSETPOS=-1;COUNT=3",
    );
  });

  it("sorts a plain BYDAY into week order", () => {
    expect(normalise("FREQ=WEEKLY;BYDAY=WE,MO,FR")).toBe(
      "FREQ=WEEKLY;BYDAY=MO,WE,FR",
    );
  });

  it("sorts BYDAY relative to WKST", () => {
    expect(normalise("FREQ=WEEKLY;WKST=SU;BYDAY=MO,SU")).toBe(
      "FREQ=WEEKLY;WKST=SU;BYDAY=SU,MO",
    );
  });

  it("leaves an ordinal BYDAY list in its authored order", () => {
    expect(normalise("FREQ=MONTHLY;BYDAY=-1FR,1MO")).toBe(
      "FREQ=MONTHLY;BYDAY=-1FR,1MO",
    );
  });

  it("re-emits preserved extras at the end", () => {
    expect(normalise("FREQ=DAILY;BYHOUR=9;COUNT=4")).toBe(
      "FREQ=DAILY;COUNT=4;BYHOUR=9",
    );
  });

  it("can emit the RRULE: prefix", () => {
    expect(serializeRRule({ freq: "DAILY" }, { prefix: true })).toBe(
      "RRULE:FREQ=DAILY",
    );
  });

  it("throws when COUNT and UNTIL are both present", () => {
    expect(() =>
      serializeRRule({
        freq: "DAILY",
        count: 3,
        until: { year: 2026, month: 12, day: 12 },
      }),
    ).toThrow(RangeError);
  });
});

describe("round-trip — serializeRRule(parseRRule(s)) normalises", () => {
  /** [input, normalised]. Twenty-odd rules of the sort real calendars emit. */
  const table: ReadonlyArray<readonly [string, string]> = [
    ["FREQ=DAILY", "FREQ=DAILY"],
    ["FREQ=DAILY;INTERVAL=1", "FREQ=DAILY"],
    ["FREQ=DAILY;INTERVAL=2", "FREQ=DAILY;INTERVAL=2"],
    ["FREQ=DAILY;COUNT=5", "FREQ=DAILY;COUNT=5"],
    ["FREQ=DAILY;UNTIL=20261212", "FREQ=DAILY;UNTIL=20261212"],
    ["FREQ=WEEKLY", "FREQ=WEEKLY"],
    ["FREQ=WEEKLY;BYDAY=MO", "FREQ=WEEKLY;BYDAY=MO"],
    ["FREQ=WEEKLY;INTERVAL=2;BYDAY=MO,WE", "FREQ=WEEKLY;INTERVAL=2;BYDAY=MO,WE"],
    [
      "FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR",
      "FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR",
    ],
    ["FREQ=WEEKLY;BYDAY=SA,SU;WKST=SU", "FREQ=WEEKLY;WKST=SU;BYDAY=SU,SA"],
    [
      "FREQ=WEEKLY;INTERVAL=2;BYDAY=TH;UNTIL=20270101T000000Z",
      "FREQ=WEEKLY;INTERVAL=2;BYDAY=TH;UNTIL=20270101T000000Z",
    ],
    ["FREQ=MONTHLY", "FREQ=MONTHLY"],
    ["FREQ=MONTHLY;BYMONTHDAY=15", "FREQ=MONTHLY;BYMONTHDAY=15"],
    ["FREQ=MONTHLY;BYMONTHDAY=-1", "FREQ=MONTHLY;BYMONTHDAY=-1"],
    ["FREQ=MONTHLY;BYDAY=3TU", "FREQ=MONTHLY;BYDAY=3TU"],
    ["FREQ=MONTHLY;BYDAY=-1FR", "FREQ=MONTHLY;BYDAY=-1FR"],
    [
      "FREQ=MONTHLY;BYDAY=TU;BYSETPOS=3",
      "FREQ=MONTHLY;BYDAY=TU;BYSETPOS=3",
    ],
    [
      "FREQ=MONTHLY;INTERVAL=3;BYMONTHDAY=1;COUNT=12",
      "FREQ=MONTHLY;INTERVAL=3;BYMONTHDAY=1;COUNT=12",
    ],
    [
      "FREQ=MONTHLY;BYDAY=MO,TU,WE,TH,FR;BYSETPOS=-1",
      "FREQ=MONTHLY;BYDAY=MO,TU,WE,TH,FR;BYSETPOS=-1",
    ],
    ["FREQ=YEARLY", "FREQ=YEARLY"],
    [
      "FREQ=YEARLY;BYMONTH=6;BYMONTHDAY=1",
      "FREQ=YEARLY;BYMONTH=6;BYMONTHDAY=1",
    ],
    [
      "FREQ=YEARLY;BYMONTH=11;BYDAY=4TH",
      "FREQ=YEARLY;BYMONTH=11;BYDAY=4TH",
    ],
    [
      "FREQ=YEARLY;INTERVAL=2;BYMONTH=3;BYMONTHDAY=17;UNTIL=20301231",
      "FREQ=YEARLY;INTERVAL=2;BYMONTH=3;BYMONTHDAY=17;UNTIL=20301231",
    ],
    ["rrule:freq=weekly;byday=mo,we", "FREQ=WEEKLY;BYDAY=MO,WE"],
    ["FREQ=DAILY;BYHOUR=9,17", "FREQ=DAILY;BYHOUR=9,17"],
  ];

  for (const [input, expected] of table) {
    it(`${input} → ${expected}`, () => {
      expect(normalise(input)).toBe(expected);
    });
  }

  it("is idempotent — normalising twice changes nothing", () => {
    for (const [input] of table) {
      const once = normalise(input);
      expect(normalise(once)).toBe(once);
    }
  });

  it("preserves the meaning of every rule in the table", () => {
    /** Explicit defaults are equivalent to their absence. */
    const canonical = (parts: RRuleParts): RRuleParts => {
      const out = { ...parts };
      if (out.interval === 1) delete out.interval;
      if (out.wkst === "MO") delete out.wkst;
      if (out.byDay) out.byDay = [...out.byDay].sort((a, b) => a.weekday.localeCompare(b.weekday));
      return out;
    };
    for (const [input] of table) {
      expect(canonical(parsed(normalise(input)))).toEqual(
        canonical(parsed(input)),
      );
    }
  });
});

describe("describeRRule — the spec's examples", () => {
  const cases: ReadonlyArray<readonly [string, string]> = [
    ["FREQ=WEEKLY", "Every week"],
    ["FREQ=WEEKLY;INTERVAL=2;BYDAY=MO,WE", "Every 2 weeks on Mon and Wed"],
    ["FREQ=DAILY;COUNT=5", "Every day, 5 times"],
    ["FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR", "Every weekday"],
    ["FREQ=MONTHLY;BYDAY=3TU", "Every month on the third Tuesday"],
    ["FREQ=MONTHLY;BYDAY=-1FR", "Every month on the last Friday"],
    ["FREQ=MONTHLY;BYMONTHDAY=15", "Every month on day 15"],
    ["FREQ=YEARLY;BYMONTH=6;BYMONTHDAY=1", "Every year on 1 June"],
    [
      "FREQ=WEEKLY;INTERVAL=2;BYDAY=MO,WE;UNTIL=20261212",
      "Every 2 weeks on Mon and Wed, until 12 Dec 2026",
    ],
  ];

  for (const [rule, expected] of cases) {
    it(`${rule} → "${expected}"`, () => {
      expect(describeRRule(rule)).toBe(expected);
    });
  }
});

describe("describeRRule — intervals and pluralisation", () => {
  const cases: ReadonlyArray<readonly [string, string]> = [
    ["FREQ=DAILY", "Every day"],
    ["FREQ=DAILY;INTERVAL=2", "Every 2 days"],
    ["FREQ=WEEKLY", "Every week"],
    ["FREQ=WEEKLY;INTERVAL=2", "Every 2 weeks"],
    ["FREQ=WEEKLY;INTERVAL=1", "Every week"],
    ["FREQ=MONTHLY", "Every month"],
    ["FREQ=MONTHLY;INTERVAL=6", "Every 6 months"],
    ["FREQ=YEARLY", "Every year"],
    ["FREQ=YEARLY;INTERVAL=2", "Every 2 years"],
  ];

  for (const [rule, expected] of cases) {
    it(`${rule} → "${expected}"`, () => {
      expect(describeRRule(rule)).toBe(expected);
    });
  }

  it("does not use the weekday idiom above interval 1", () => {
    expect(describeRRule("FREQ=WEEKLY;INTERVAL=2;BYDAY=MO,TU,WE,TH,FR")).toBe(
      "Every 2 weeks on Mon, Tue, Wed, Thu and Fri",
    );
  });

  it("recognises the weekday idiom whatever order the days come in", () => {
    expect(describeRRule("FREQ=WEEKLY;BYDAY=FR,MO,TH,TU,WE")).toBe(
      "Every weekday",
    );
  });
});

describe("describeRRule — ordinals", () => {
  const cases: ReadonlyArray<readonly [string, string]> = [
    ["FREQ=MONTHLY;BYDAY=1MO", "Every month on the first Monday"],
    ["FREQ=MONTHLY;BYDAY=2MO", "Every month on the second Monday"],
    ["FREQ=MONTHLY;BYDAY=3MO", "Every month on the third Monday"],
    ["FREQ=MONTHLY;BYDAY=4MO", "Every month on the fourth Monday"],
    ["FREQ=MONTHLY;BYDAY=5MO", "Every month on the fifth Monday"],
    ["FREQ=MONTHLY;BYDAY=-1MO", "Every month on the last Monday"],
    ["FREQ=MONTHLY;BYDAY=-2MO", "Every month on the second to last Monday"],
  ];

  for (const [rule, expected] of cases) {
    it(`${rule} → "${expected}"`, () => {
      expect(describeRRule(rule)).toBe(expected);
    });
  }

  it("reads BYDAY+BYSETPOS the same as an ordinal BYDAY", () => {
    expect(describeRRule("FREQ=MONTHLY;BYDAY=TU;BYSETPOS=3")).toBe(
      describeRRule("FREQ=MONTHLY;BYDAY=3TU"),
    );
  });

  it("recognises the last-weekday-of-the-month idiom", () => {
    expect(describeRRule("FREQ=MONTHLY;BYDAY=MO,TU,WE,TH,FR;BYSETPOS=-1")).toBe(
      "Every month on the last weekday",
    );
  });
});

describe("describeRRule — monthly and yearly clauses", () => {
  const cases: ReadonlyArray<readonly [string, string]> = [
    ["FREQ=MONTHLY;BYMONTHDAY=1,15", "Every month on days 1 and 15"],
    ["FREQ=MONTHLY;BYMONTHDAY=1,15,28", "Every month on days 1, 15 and 28"],
    ["FREQ=MONTHLY;BYMONTHDAY=-1", "Every month on the last day"],
    ["FREQ=MONTHLY;BYDAY=MO,WE", "Every month on Mon and Wed"],
    ["FREQ=YEARLY;BYMONTH=6", "Every year in June"],
    ["FREQ=YEARLY;BYMONTH=6,7", "Every year in June and July"],
    [
      "FREQ=YEARLY;BYMONTH=11;BYDAY=4TH",
      "Every year on the fourth Thursday of November",
    ],
    [
      "FREQ=YEARLY;BYMONTH=12;BYMONTHDAY=25",
      "Every year on 25 December",
    ],
    [
      "FREQ=YEARLY;BYMONTH=5;BYMONTHDAY=-1",
      "Every year in May on the last day",
    ],
    ["FREQ=DAILY;BYDAY=MO,FR", "Every day on Mon and Fri"],
  ];

  for (const [rule, expected] of cases) {
    it(`${rule} → "${expected}"`, () => {
      expect(describeRRule(rule)).toBe(expected);
    });
  }
});

describe("describeRRule — ends", () => {
  it("describes a count", () => {
    expect(describeRRule("FREQ=WEEKLY;COUNT=10")).toBe("Every week, 10 times");
  });

  it("says 'once' rather than '1 times'", () => {
    expect(describeRRule("FREQ=WEEKLY;COUNT=1")).toBe("Every week, once");
  });

  it("describes both UNTIL forms identically — no timezone shift", () => {
    expect(describeRRule("FREQ=DAILY;UNTIL=20261212")).toBe(
      "Every day, until 12 Dec 2026",
    );
    expect(describeRRule("FREQ=DAILY;UNTIL=20261212T235959Z")).toBe(
      "Every day, until 12 Dec 2026",
    );
    expect(describeRRule("FREQ=DAILY;UNTIL=20261212T000000Z")).toBe(
      "Every day, until 12 Dec 2026",
    );
  });
});

describe("describeRRule — options and inputs", () => {
  it("accepts already-parsed parts", () => {
    expect(describeRRule({ freq: "WEEKLY", interval: 2 })).toBe("Every 2 weeks");
  });

  it("falls back for unparseable rules", () => {
    expect(describeRRule("FREQ=NONSENSE")).toBe("Custom rule");
    expect(describeRRule("")).toBe("Custom rule");
    expect(describeRRule("garbage", { fallback: "Unsupported" })).toBe(
      "Unsupported",
    );
  });

  it("uses injected weekday and month names", () => {
    const opts = {
      weekdays: [
        "dimanche",
        "lundi",
        "mardi",
        "mercredi",
        "jeudi",
        "vendredi",
        "samedi",
      ],
      weekdaysShort: ["dim", "lun", "mar", "mer", "jeu", "ven", "sam"],
      months: [
        "janvier",
        "février",
        "mars",
        "avril",
        "mai",
        "juin",
        "juillet",
        "août",
        "septembre",
        "octobre",
        "novembre",
        "décembre",
      ],
    };
    expect(describeRRule("FREQ=WEEKLY;BYDAY=MO,WE", opts)).toBe(
      "Every week on lun and mer",
    );
    expect(describeRRule("FREQ=YEARLY;BYMONTH=6;BYMONTHDAY=1", opts)).toBe(
      "Every year on 1 juin",
    );
    expect(describeRRule("FREQ=MONTHLY;BYDAY=3TU", opts)).toBe(
      "Every month on the third mardi",
    );
  });

  it("uses injected ordinal words", () => {
    expect(
      describeRRule("FREQ=MONTHLY;BYDAY=-1FR", { lastOrdinal: "final" }),
    ).toBe("Every month on the final Friday");
  });

  it("uses an injected UNTIL formatter", () => {
    expect(
      describeRRule("FREQ=DAILY;UNTIL=20261212", {
        formatUntil: (u) => `${u.year}-${u.month}-${u.day}`,
      }),
    ).toBe("Every day, until 2026-12-12");
  });

  it("exposes its en-US defaults for spread-and-override", () => {
    expect(DEFAULT_DESCRIBE_OPTIONS.weekdaysShort[1]).toBe("Mon");
    expect(DEFAULT_DESCRIBE_OPTIONS.monthsShort[11]).toBe("Dec");
    expect(
      describeRRule("FREQ=WEEKLY;BYDAY=MO", {
        ...DEFAULT_DESCRIBE_OPTIONS,
        weekdaysShort: ["S", "M", "T", "W", "T", "F", "S"],
      }),
    ).toBe("Every week on M");
  });

  it("describes every preset rule without falling back", () => {
    const anchor = new Date(2026, 7, 18); // Tue 18 Aug 2026
    for (const preset of presetsFor(anchor)) {
      if (!preset.rule) continue;
      expect(describeRRule(preset.rule)).not.toBe("Custom rule");
    }
  });
});

describe("isExpressible", () => {
  const expressible = [
    "FREQ=DAILY",
    "FREQ=DAILY;INTERVAL=3",
    "FREQ=DAILY;COUNT=5",
    "FREQ=DAILY;UNTIL=20261212",
    "FREQ=WEEKLY;BYDAY=MO,WE",
    "FREQ=WEEKLY;INTERVAL=2;BYDAY=MO,TU,WE,TH,FR",
    "FREQ=WEEKLY;WKST=SU;BYDAY=SU",
    "FREQ=MONTHLY;BYMONTHDAY=15",
    "FREQ=MONTHLY;BYMONTHDAY=-1",
    "FREQ=MONTHLY;BYDAY=3TU",
    "FREQ=MONTHLY;BYDAY=-1FR",
    "FREQ=MONTHLY;BYDAY=TU;BYSETPOS=-1",
    "FREQ=YEARLY;BYMONTH=6;BYMONTHDAY=1",
    "FREQ=YEARLY;BYMONTH=11;BYDAY=4TH",
    "FREQ=YEARLY",
  ];

  for (const rule of expressible) {
    it(`accepts ${rule}`, () => {
      expect(isExpressible(rule)).toBe(true);
    });
  }

  const inexpressible: ReadonlyArray<readonly [string, string]> = [
    ["an unmodelled property", "FREQ=DAILY;BYHOUR=9"],
    ["BYWEEKNO", "FREQ=YEARLY;BYWEEKNO=20"],
    ["BYYEARDAY", "FREQ=YEARLY;BYYEARDAY=100"],
    ["multi-valued BYMONTHDAY", "FREQ=MONTHLY;BYMONTHDAY=1,15"],
    ["multi-valued BYMONTH", "FREQ=YEARLY;BYMONTH=6,7"],
    ["multi-valued BYSETPOS", "FREQ=MONTHLY;BYDAY=MO;BYSETPOS=1,-1"],
    ["an ordinal beyond fifth", "FREQ=MONTHLY;BYDAY=20MO"],
    ["a multi-day ordinal BYDAY", "FREQ=MONTHLY;BYDAY=1MO,1TU"],
    ["BYDAY plus BYMONTHDAY", "FREQ=MONTHLY;BYDAY=MO;BYMONTHDAY=15"],
    ["BYSETPOS without BYDAY", "FREQ=MONTHLY;BYMONTHDAY=1;BYSETPOS=1"],
    ["an ordinal BYDAY plus BYSETPOS", "FREQ=MONTHLY;BYDAY=1MO;BYSETPOS=1"],
    ["BYDAY under DAILY", "FREQ=DAILY;BYDAY=MO"],
    ["BYMONTHDAY under WEEKLY", "FREQ=WEEKLY;BYMONTHDAY=15"],
    ["an ordinal BYDAY under WEEKLY", "FREQ=WEEKLY;BYDAY=2MO"],
    ["BYMONTH under MONTHLY", "FREQ=MONTHLY;BYMONTH=6"],
    ["a monthly clause with no month under YEARLY", "FREQ=YEARLY;BYMONTHDAY=1"],
    ["the last-weekday-of-month idiom", "FREQ=MONTHLY;BYDAY=MO,TU,WE,TH,FR;BYSETPOS=-1"],
  ];

  for (const [label, rule] of inexpressible) {
    it(`rejects ${label}`, () => {
      expect(isExpressible(rule)).toBe(false);
    });
  }

  it("rejects null, undefined, and unparseable strings", () => {
    expect(isExpressible(null)).toBe(false);
    expect(isExpressible(undefined)).toBe(false);
    expect(isExpressible("")).toBe(false);
    expect(isExpressible("FREQ=HOURLY")).toBe(false);
  });

  it("accepts already-parsed parts", () => {
    expect(isExpressible({ freq: "WEEKLY", byDay: [{ weekday: "MO" }] })).toBe(
      true,
    );
    expect(isExpressible({ freq: "WEEKLY", byMonthDay: [1] })).toBe(false);
  });

  it("still describes rules it cannot express — nothing is dropped", () => {
    for (const [, rule] of inexpressible) {
      const parts = parseRRule(rule);
      expect(parts, rule).not.toBeNull();
      // Round-trips intact even though the builder must show it read-only.
      expect(parseRRule(serializeRRule(parts as RRuleParts))).toEqual(parts);
    }
  });
});

describe("ends helpers", () => {
  it("reads the end condition off a rule", () => {
    expect(endOf({ freq: "DAILY" })).toEqual({ type: "never" });
    expect(endOf(parsed("FREQ=DAILY;COUNT=5"))).toEqual({
      type: "count",
      count: 5,
    });
    expect(endOf(parsed("FREQ=DAILY;UNTIL=20261212"))).toEqual({
      type: "until",
      until: { year: 2026, month: 12, day: 12 },
    });
  });

  it("clears the losing branch when switching ends", () => {
    const counted = parsed("FREQ=DAILY;COUNT=5");
    const dated = withEnd(counted, {
      type: "until",
      until: { year: 2026, month: 12, day: 12 },
    });
    expect(dated.count).toBeUndefined();
    expect(serializeRRule(dated)).toBe("FREQ=DAILY;UNTIL=20261212");
    expect(serializeRRule(withEnd(dated, { type: "never" }))).toBe("FREQ=DAILY");
    expect(
      serializeRRule(withEnd(dated, { type: "count", count: 2 })),
    ).toBe("FREQ=DAILY;COUNT=2");
  });

  it("does not mutate its input", () => {
    const counted = parsed("FREQ=DAILY;COUNT=5");
    withEnd(counted, { type: "never" });
    expect(counted.count).toBe(5);
  });
});

describe("UNTIL ⇄ Date", () => {
  it("round-trips a date-only UNTIL through a local Date", () => {
    const until = { year: 2026, month: 12, day: 12 };
    const date = untilToDate(until);
    expect([date.getFullYear(), date.getMonth(), date.getDate()]).toEqual([
      2026, 11, 12,
    ]);
    expect(untilFromDate(date)).toEqual(until);
  });

  it("round-trips the date-time form", () => {
    const until = {
      year: 2026,
      month: 12,
      day: 12,
      time: { hour: 17, minute: 30, second: 0 },
      utc: true,
    };
    expect(untilFromDate(untilToDate(until), { withTime: true })).toEqual(until);
  });

  it("can emit a zone-less date-time", () => {
    const date = new Date(2026, 11, 12, 9, 0, 0);
    expect(untilFromDate(date, { withTime: true, utc: false })).toEqual({
      year: 2026,
      month: 12,
      day: 12,
      time: { hour: 9, minute: 0, second: 0 },
    });
  });

  it("does not shift the calendar day of a Z-suffixed UNTIL", () => {
    // The whole point: whatever the ambient zone, 12 Dec stays 12 Dec.
    const until = parsed("FREQ=DAILY;UNTIL=20261212T235959Z").until!;
    expect(untilToDate(until).getDate()).toBe(12);
  });
});

describe("presets", () => {
  /** Tue 18 Aug 2026 — the third Tuesday of a 31-day month. */
  const anchor = new Date(2026, 7, 18);

  it("offers the spec's menu in order", () => {
    expect(presetsFor(anchor).map((p) => p.id)).toEqual([
      "none",
      "daily",
      "weekly",
      "weekdays",
      "monthly-day",
      "monthly-nth",
      "yearly",
      "custom",
    ]);
  });

  it("interpolates the anchor date into labels", () => {
    const byId = Object.fromEntries(
      presetsFor(anchor).map((p) => [p.id, p.label]),
    );
    expect(byId.none).toBe("Does not repeat");
    expect(byId.daily).toBe("Daily");
    expect(byId.weekly).toBe("Weekly on Tuesday");
    expect(byId.weekdays).toBe("Every weekday (Mon–Fri)");
    expect(byId["monthly-day"]).toBe("Monthly on day 18");
    expect(byId["monthly-nth"]).toBe("Monthly on the third Tuesday");
    expect(byId.yearly).toBe("Annually on 18 August");
    expect(byId.custom).toBe("Custom…");
  });

  it("builds the matching rules", () => {
    const byId = Object.fromEntries(
      presetsFor(anchor).map((p) => [p.id, p.rule]),
    );
    expect(byId.none).toBeNull();
    expect(byId.custom).toBeNull();
    expect(byId.daily).toBe("FREQ=DAILY");
    expect(byId.weekly).toBe("FREQ=WEEKLY;BYDAY=TU");
    expect(byId.weekdays).toBe("FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR");
    expect(byId["monthly-day"]).toBe("FREQ=MONTHLY;BYMONTHDAY=18");
    expect(byId["monthly-nth"]).toBe("FREQ=MONTHLY;BYDAY=3TU");
    expect(byId.yearly).toBe("FREQ=YEARLY;BYMONTH=8;BYMONTHDAY=18");
  });

  it("emits already-normalised, expressible rules", () => {
    for (const preset of presetsFor(anchor)) {
      if (!preset.rule) continue;
      expect(normalise(preset.rule)).toBe(preset.rule);
      expect(isExpressible(preset.rule)).toBe(true);
    }
  });

  it("prefers 'last' when the anchor is the final such weekday", () => {
    // Tue 25 Aug 2026 is both the fourth and the last Tuesday of August.
    const last = new Date(2026, 7, 25);
    const nth = presetsFor(last).find((p) => p.id === "monthly-nth");
    expect(nth?.label).toBe("Monthly on the last Tuesday");
    expect(nth?.rule).toBe("FREQ=MONTHLY;BYDAY=-1TU");
  });

  it("computes the occurrence index across a month", () => {
    // September 2026: Tuesdays fall on 1, 8, 15, 22, 29.
    expect(nthWeekdayOfMonth(new Date(2026, 8, 1))).toBe(1);
    expect(nthWeekdayOfMonth(new Date(2026, 8, 8))).toBe(2);
    expect(nthWeekdayOfMonth(new Date(2026, 8, 15))).toBe(3);
    expect(nthWeekdayOfMonth(new Date(2026, 8, 22))).toBe(4);
    expect(nthWeekdayOfMonth(new Date(2026, 8, 29))).toBe(-1);
  });

  it("handles February in a leap year", () => {
    // Feb 2020 has 29 days, so Saturdays are 1, 8, 15, 22, 29.
    expect(nthWeekdayOfMonth(new Date(2020, 1, 29))).toBe(-1);
    expect(nthWeekdayOfMonth(new Date(2020, 1, 22))).toBe(4);
    expect(nthWeekdayOfMonth(new Date(2020, 1, 15))).toBe(3);
  });

  it("calls day 22 of a 28-day February the last of its weekday", () => {
    // Feb 2021 has 28 days: the 22nd is the fourth *and* last Monday.
    expect(nthWeekdayOfMonth(new Date(2021, 1, 22))).toBe(-1);
  });

  it("maps Date#getDay onto RFC codes", () => {
    expect(weekdayCodeOf(new Date(2026, 7, 16))).toBe("SU");
    expect(weekdayCodeOf(new Date(2026, 7, 18))).toBe("TU");
    expect(weekdayCodeOf(new Date(2026, 7, 22))).toBe("SA");
  });
});

describe("presetIdFor", () => {
  const anchor = new Date(2026, 7, 18);

  it("returns 'none' for an absent rule", () => {
    expect(presetIdFor(null, anchor)).toBe("none");
    expect(presetIdFor(undefined, anchor)).toBe("none");
    expect(presetIdFor("", anchor)).toBe("none");
  });

  it("matches every preset back to its own id", () => {
    for (const preset of presetsFor(anchor)) {
      if (!preset.rule) continue;
      expect(presetIdFor(preset.rule, anchor)).toBe(preset.id);
    }
  });

  it("matches through normalisation", () => {
    expect(presetIdFor("rrule:freq=weekly;byday=TU", anchor)).toBe("weekly");
    expect(presetIdFor("FREQ=WEEKLY;INTERVAL=1;BYDAY=FR,MO,TH,TU,WE", anchor)).toBe(
      "weekdays",
    );
  });

  it("falls through to 'custom' for anything else", () => {
    expect(presetIdFor("FREQ=WEEKLY;INTERVAL=2;BYDAY=MO", anchor)).toBe(
      "custom",
    );
    expect(presetIdFor("FREQ=DAILY;BYHOUR=9", anchor)).toBe("custom");
    expect(presetIdFor("garbage", anchor)).toBe("custom");
  });

  it("does not match a preset built for a different anchor", () => {
    // The Monday preset is not the Tuesday anchor's weekly preset.
    expect(presetIdFor("FREQ=WEEKLY;BYDAY=MO", anchor)).toBe("custom");
  });
});
