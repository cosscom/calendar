import { describe, expect, it } from "vitest";
import { createSettings, DEFAULT_SETTINGS } from "./calendar-config";
import {
  DEFAULT_QUICK_ADD_MIN,
  formatMinutes,
  formatRange,
  HOUR_HEIGHT,
  minutesToPx,
  pxToMinutes,
  resolveView,
  snapCell,
  snapMinutes,
} from "./calendar-types";

describe("createSettings — defaults", () => {
  it("reproduces the module constants exactly", () => {
    const g = DEFAULT_SETTINGS;
    expect(g.hourHeight).toBe(HOUR_HEIGHT);
    expect(g.dayStartHour).toBe(0);
    expect(g.dayEndHour).toBe(24);
    expect(g.snapMinutes).toBe(15);
    expect(g.snapFineMinutes).toBe(5);
    expect(g.minEventMinutes).toBe(15);
    expect(g.defaultEventMinutes).toBe(DEFAULT_QUICK_ADD_MIN);
    expect(g.creatable).toBe(true);
    expect(g.canvasHeight).toBe(24 * 64);
  });

  it("agrees with the legacy px↔time helpers at every hour", () => {
    for (let h = 0; h <= 24; h++) {
      expect(DEFAULT_SETTINGS.minutesToPx(h * 60)).toBe(minutesToPx(h * 60));
      expect(DEFAULT_SETTINGS.pxToMinutes(h * 64)).toBe(pxToMinutes(h * 64));
    }
  });
});

describe("createSettings — hourHeight", () => {
  const g = createSettings({ hourHeight: 96 });

  it("scales positions and durations", () => {
    expect(g.minutesToPx(60)).toBe(96);
    expect(g.minutesToPx(90)).toBe(144);
    expect(g.durationToPx(30)).toBe(48);
    expect(g.canvasHeight).toBe(24 * 96);
  });

  it("round-trips px↔minutes", () => {
    for (const min of [0, 7, 15, 450, 719, 1439]) {
      expect(g.pxToMinutes(g.minutesToPx(min))).toBeCloseTo(min, 9);
      expect(g.pxToDuration(g.durationToPx(min))).toBeCloseTo(min, 9);
    }
  });

  it("clamps a nonsensical height rather than dividing by zero", () => {
    expect(createSettings({ hourHeight: 0 }).hourHeight).toBe(8);
    expect(Number.isFinite(createSettings({ hourHeight: 0 }).pxToMinutes(10))).toBe(
      true,
    );
    expect(createSettings({ hourHeight: NaN }).hourHeight).toBe(64);
  });
});

describe("createSettings — clipped day range", () => {
  const g = createSettings({ dayStartHour: 7, dayEndHour: 20 });

  it("puts the window's start at y = 0", () => {
    expect(g.minutesToPx(7 * 60)).toBe(0);
    expect(g.dayStartMin).toBe(420);
    expect(g.dayEndMin).toBe(1200);
  });

  it("measures the canvas by the window, not the day", () => {
    expect(g.canvasHeight).toBe(13 * 64);
    expect(g.minutesToPx(g.dayEndMin)).toBe(g.canvasHeight);
  });

  it("separates POSITION from LENGTH — the bug a full day hides", () => {
    // 9–10am: 2h below the top of the window, but only 1h long
    expect(g.minutesToPx(9 * 60)).toBe(128);
    expect(g.durationToPx(60)).toBe(64);
    // at the 0–24 default the two are indistinguishable, which is exactly
    // why every `end - start` call site has to use `durationToPx`
    expect(DEFAULT_SETTINGS.minutesToPx(60)).toBe(
      DEFAULT_SETTINGS.durationToPx(60),
    );
  });

  it("inverts back to absolute minutes from midnight", () => {
    expect(g.pxToMinutes(0)).toBe(7 * 60);
    expect(g.pxToMinutes(128)).toBe(9 * 60);
    for (const min of [420, 500, 1199]) {
      expect(g.pxToMinutes(g.minutesToPx(min))).toBeCloseTo(min, 9);
    }
  });

  it("clamps into the window at both ends", () => {
    expect(g.clampMinutes(0)).toBe(420);
    expect(g.clampMinutes(9 * 60)).toBe(540);
    expect(g.clampMinutes(23 * 60)).toBe(1200);
  });

  it("composes with a non-default hour height", () => {
    const h = createSettings({ dayStartHour: 8, dayEndHour: 18, hourHeight: 40 });
    expect(h.canvasHeight).toBe(400);
    expect(h.minutesToPx(8 * 60)).toBe(0);
    expect(h.minutesToPx(13 * 60)).toBe(200);
    expect(h.pxToMinutes(200)).toBe(13 * 60);
    expect(h.durationToPx(90)).toBe(60);
  });

  it("never produces an empty or inverted window", () => {
    const inverted = createSettings({ dayStartHour: 18, dayEndHour: 9 });
    expect(inverted.dayEndHour).toBe(19);
    expect(inverted.canvasHeight).toBeGreaterThan(0);
    const empty = createSettings({ dayStartHour: 9, dayEndHour: 9 });
    expect(empty.dayEndHour).toBe(10);
  });

  it("clamps out-of-range hours", () => {
    expect(createSettings({ dayStartHour: -4 }).dayStartHour).toBe(0);
    expect(createSettings({ dayEndHour: 48 }).dayEndHour).toBe(24);
  });
});

describe("createSettings — snap + minimum event", () => {
  it("passes the values through", () => {
    const g = createSettings({
      snapMinutes: 30,
      snapFineMinutes: 1,
      minEventMinutes: 45,
    });
    expect(g.snapMinutes).toBe(30);
    expect(g.snapFineMinutes).toBe(1);
    expect(g.minEventMinutes).toBe(45);
  });

  it("refuses a zero step, which would snap everything to NaN", () => {
    expect(createSettings({ snapMinutes: 0 }).snapMinutes).toBe(1);
    expect(createSettings({ minEventMinutes: 0 }).minEventMinutes).toBe(1);
  });
});

describe("createSettings — default event length and creatable", () => {
  it("passes the values through", () => {
    const g = createSettings({ defaultEventMinutes: 45, creatable: false });
    expect(g.defaultEventMinutes).toBe(45);
    expect(g.creatable).toBe(false);
  });

  it("clamps the length to a real duration and reads anything but `false` as creatable", () => {
    expect(createSettings({ defaultEventMinutes: 0 }).defaultEventMinutes).toBe(1);
    expect(createSettings({ defaultEventMinutes: Number.NaN }).defaultEventMinutes).toBe(30);
    expect(createSettings({ creatable: undefined }).creatable).toBe(true);
  });
});

describe("snapCell", () => {
  it("is the start of the cell a minute is in, where snapMinutes is the nearest line", () => {
    expect(snapCell(560, 30)).toBe(540);
    expect(snapMinutes(560, 30)).toBe(570);
    expect(snapCell(540, 30)).toBe(540);
  });

  it("keeps a minute a hair under a line in the cell that starts there", () => {
    expect(snapCell(539.9999999, 30)).toBe(540);
  });
});

describe("formatMinutes — back-compatible by default", () => {
  it("keeps the legacy en-US output with no options", () => {
    expect(formatMinutes(0)).toBe("12 AM");
    expect(formatMinutes(9 * 60)).toBe("9 AM");
    expect(formatMinutes(9 * 60 + 30)).toBe("9:30 AM");
    expect(formatMinutes(12 * 60)).toBe("12 PM");
    expect(formatMinutes(13 * 60 + 5)).toBe("1:05 PM");
    expect(formatMinutes(1440)).toBe("12 AM");
  });

  it("keeps it with an empty options object too", () => {
    expect(formatMinutes(9 * 60, {})).toBe("9 AM");
    expect(formatRange(9 * 60, 10 * 60, {})).toBe("9 AM – 10 AM");
  });

  it("renders a 24-hour clock when asked", () => {
    expect(formatMinutes(9 * 60, { hour12: false })).toBe("09:00");
    expect(formatMinutes(13 * 60 + 30, { hour12: false })).toBe("13:30");
    expect(formatMinutes(0, { hour12: false })).toBe("00:00");
  });

  it("forces 12-hour on a 24-hour locale and back", () => {
    expect(formatMinutes(13 * 60, { locale: "en-GB", hour12: true })).toMatch(
      /1(\s| )?pm/i,
    );
    expect(formatMinutes(13 * 60, { locale: "en-US", hour12: false })).toBe(
      "13:00",
    );
  });

  it("lets the locale decide when hour12 is omitted", () => {
    expect(formatMinutes(13 * 60, { locale: "en-GB" })).toBe("13:00");
    expect(formatMinutes(13 * 60, { locale: "en-US" })).toMatch(/1(\s| )PM/i);
  });

  it("falls back rather than throwing on a bad tag", () => {
    expect(formatMinutes(9 * 60, { locale: "not a tag" })).toBe("9 AM");
  });

  it("formatRange uses the same options for both ends", () => {
    expect(formatRange(9 * 60, 17 * 60 + 30, { hour12: false })).toBe(
      "09:00 – 17:30",
    );
  });
});

describe("settings formatters", () => {
  it("bind the configured locale and clock", () => {
    const g = createSettings({ hour12: false });
    expect(g.formatMinutes(9 * 60)).toBe("09:00");
    expect(g.formatRange(9 * 60, 10 * 60)).toBe("09:00 – 10:00");
    expect(DEFAULT_SETTINGS.formatRange(9 * 60, 10 * 60)).toBe("9 AM – 10 AM");
  });
});

describe("resolveView — locale", () => {
  const date = new Date(2026, 1, 11); // Wed 11 Feb 2026

  it("defaults to en-US weekday names", () => {
    expect(resolveView("week", 1, date).namesShort[0]).toBe("Mon");
    expect(resolveView("week", 1, date, {}).namesShort[0]).toBe("Mon");
  });

  it("honours a locale when given one", () => {
    const v = resolveView("week", 1, date, { locale: "fr-FR" });
    expect(v.namesLong[0]).toBe("lundi");
  });
});
