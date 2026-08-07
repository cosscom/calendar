import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  clampZoom,
  DEFAULT_DENSITY,
  DEFAULT_DENSITY_STATE,
  DENSITY_TOKENS,
  densityTokens,
  densityVars,
  getDensityState,
  isDefaultZoom,
  isDensity,
  MAX_HOUR_HEIGHT,
  MIN_HOUR_HEIGHT,
  minuteUnderAnchor,
  anchoredScrollTop,
  readStoredDensity,
  resetDensityStore,
  resolveHourHeight,
  setDensity,
  setDensityState,
  stepZoom,
  subscribeDensity,
  writeStoredDensity,
  zoomBy,
  zoomFactor,
  zoomLabel,
  ZOOM_DEFAULT,
  ZOOM_MAX,
  ZOOM_MIN,
  ZOOM_STEPS,
} from "./density";
import { createSettings } from "./calendar-config";

describe("zoom ladder", () => {
  it("centres on 100%", () => {
    expect(ZOOM_STEPS[ZOOM_DEFAULT]).toBe(1);
    expect(zoomFactor(ZOOM_DEFAULT)).toBe(1);
    expect(isDefaultZoom(ZOOM_DEFAULT)).toBe(true);
  });

  it("is strictly increasing", () => {
    for (let i = 1; i < ZOOM_STEPS.length; i++)
      expect(ZOOM_STEPS[i]).toBeGreaterThan(ZOOM_STEPS[i - 1]);
  });

  it("clamps junk to the default rather than throwing", () => {
    expect(clampZoom(undefined)).toBe(ZOOM_DEFAULT);
    expect(clampZoom(NaN)).toBe(ZOOM_DEFAULT);
    expect(clampZoom(Infinity)).toBe(ZOOM_DEFAULT);
  });

  it("clamps out-of-range levels into the ladder", () => {
    expect(clampZoom(-5)).toBe(ZOOM_MIN);
    expect(clampZoom(999)).toBe(ZOOM_MAX);
    expect(clampZoom(2.4)).toBe(2);
  });

  it("saturates at the ends instead of wrapping", () => {
    expect(stepZoom(ZOOM_MAX, 1)).toBe(ZOOM_MAX);
    expect(stepZoom(ZOOM_MIN, -1)).toBe(ZOOM_MIN);
  });

  /* The reason the ladder is an index and not a multiplier: n steps out must
     be undone by exactly n steps back, forever, with no float drift. */
  it("is exactly reversible", () => {
    let z = ZOOM_DEFAULT;
    for (let i = 0; i < 3; i++) z = stepZoom(z, 1);
    for (let i = 0; i < 3; i++) z = stepZoom(z, -1);
    expect(z).toBe(ZOOM_DEFAULT);
    expect(zoomFactor(z)).toBe(1);
  });

  it("labels as a percentage", () => {
    expect(zoomLabel(ZOOM_DEFAULT)).toBe("100%");
    expect(zoomLabel(ZOOM_MIN)).toBe("50%");
    expect(zoomLabel(ZOOM_MAX)).toBe("300%");
  });
});

describe("density resolution", () => {
  it("recognises only the two densities", () => {
    expect(isDensity("compact")).toBe(true);
    expect(isDensity("comfortable")).toBe(true);
    expect(isDensity("cosy")).toBe(false);
    expect(isDensity(undefined)).toBe(false);
  });

  it("falls back to the default for anything unrecognised", () => {
    expect(densityTokens(undefined)).toEqual(DENSITY_TOKENS[DEFAULT_DENSITY]);
    expect(densityTokens("nope" as never)).toEqual(
      DENSITY_TOKENS[DEFAULT_DENSITY],
    );
  });

  it("moves geometry, type and padding together", () => {
    const a = DENSITY_TOKENS.comfortable;
    const b = DENSITY_TOKENS.compact;
    expect(b.hourHeight).toBeLessThan(a.hourHeight);
    expect(b.fontSize).toBeLessThan(a.fontSize);
    expect(b.paddingBlock).toBeLessThan(a.paddingBlock);
    expect(b.paddingInline).toBeLessThan(a.paddingInline);
    expect(b.chipHeight).toBeLessThan(a.chipHeight);
  });

  it("exposes every token as a custom property", () => {
    const vars = densityVars({ density: "compact", zoom: ZOOM_DEFAULT });
    expect(vars["--kloq-event-font-size"]).toBe("11px");
    expect(vars["--kloq-event-padding-inline"]).toBe("7px");
    expect(vars["--kloq-chip-height"]).toBe("18px");
  });
});

describe("resolveHourHeight", () => {
  it("defaults to the historical 64px", () => {
    expect(resolveHourHeight({})).toBe(64);
    expect(resolveHourHeight({ density: "comfortable" })).toBe(64);
  });

  it("takes the base from the density when no prop is given", () => {
    expect(resolveHourHeight({ density: "compact" })).toBe(44);
  });

  /* The precedence contract: an explicit hourHeight is the base, so density
     may not overrule it — but zoom still multiplies it. */
  it("lets an explicit hourHeight beat the density", () => {
    expect(resolveHourHeight({ hourHeight: 80, density: "compact" })).toBe(80);
  });

  it("multiplies whichever base won", () => {
    expect(resolveHourHeight({ zoom: ZOOM_DEFAULT + 1 })).toBe(80);
    expect(resolveHourHeight({ zoom: ZOOM_DEFAULT - 1 })).toBe(56);
    expect(resolveHourHeight({ hourHeight: 80, zoom: ZOOM_DEFAULT + 2 })).toBe(120);
    expect(resolveHourHeight({ density: "compact", zoom: ZOOM_MAX })).toBe(132);
  });

  it("produces whole pixels at every rung of the comfortable base", () => {
    for (let z = ZOOM_MIN; z <= ZOOM_MAX; z++) {
      const h = resolveHourHeight({ zoom: z });
      expect(Number.isInteger(h)).toBe(true);
    }
  });

  it("clamps to the geometry bounds at both ends", () => {
    expect(resolveHourHeight({ hourHeight: 1, zoom: ZOOM_MIN })).toBe(
      MIN_HOUR_HEIGHT,
    );
    expect(resolveHourHeight({ hourHeight: 400, zoom: ZOOM_MAX })).toBe(
      MAX_HOUR_HEIGHT,
    );
  });
});

describe("createSettings — density and zoom", () => {
  it("is unchanged at the defaults", () => {
    const g = createSettings();
    expect(g.hourHeight).toBe(64);
    expect(g.density).toBe("comfortable");
    expect(g.zoom).toBe(ZOOM_DEFAULT);
  });

  it("rebuilds the px↔time scale from the zoomed height", () => {
    const g = createSettings({ zoom: ZOOM_DEFAULT + 1 }); // 80px/hr
    expect(g.hourHeight).toBe(80);
    expect(g.minutesToPx(60)).toBe(80);
    expect(g.durationToPx(30)).toBe(40);
    expect(g.pxToMinutes(80)).toBe(60);
    expect(g.canvasHeight).toBe(24 * 80);
  });

  /* Round-trip through the scale at every rung: the engine's whole geometry
     is these two functions, and a zoom that broke their inverse relationship
     would strand a drag at a plausible-looking wrong minute. */
  it("keeps pxToMinutes the exact inverse of minutesToPx at every rung", () => {
    for (let z = ZOOM_MIN; z <= ZOOM_MAX; z++) {
      const g = createSettings({ zoom: z, dayStartHour: 7, dayEndHour: 20 });
      for (const min of [420, 540, 615, 1005, 1199]) {
        expect(g.pxToMinutes(g.minutesToPx(min))).toBeCloseTo(min, 6);
      }
      expect(g.pxToDuration(g.durationToPx(45))).toBeCloseTo(45, 6);
    }
  });

  it("carries the density tokens for the stylesheet", () => {
    expect(createSettings({ density: "compact" }).densityTokens.fontSize).toBe(11);
  });

  it("ignores an unknown density instead of breaking geometry", () => {
    const g = createSettings({ density: "huge" as never });
    expect(g.density).toBe("comfortable");
    expect(g.hourHeight).toBe(64);
  });
});

describe("zoom-anchored scrolling", () => {
  const VIEWPORT = 600;

  /** what the effect does, end to end, for a given zoom change */
  function rezoom(opts: {
    from: number;
    to: number;
    scrollTop: number;
    anchorOffset: number;
    dayStartHour?: number;
  }) {
    const before = createSettings({
      hourHeight: opts.from,
      dayStartHour: opts.dayStartHour ?? 0,
    });
    const after = createSettings({
      hourHeight: opts.to,
      dayStartHour: opts.dayStartHour ?? 0,
    });
    const anchorMin = minuteUnderAnchor({
      scrollTop: opts.scrollTop,
      anchorOffset: opts.anchorOffset,
      hourHeight: before.hourHeight,
      dayStartMin: before.dayStartMin,
    });
    const scrollTop = anchoredScrollTop({
      anchorMin,
      anchorOffset: opts.anchorOffset,
      minutesToPx: after.minutesToPx,
      scrollHeight: after.canvasHeight,
      clientHeight: VIEWPORT,
    });
    // the minute that ends up under the anchor afterwards
    const landed = minuteUnderAnchor({
      scrollTop,
      anchorOffset: opts.anchorOffset,
      hourHeight: after.hourHeight,
      dayStartMin: after.dayStartMin,
    });
    return { scrollTop, anchorMin, landed };
  }

  it("reads the minute under the anchor on the old scale", () => {
    // 64px/hr, scrolled to 8am, anchor 120px down the viewport = 10am
    expect(
      minuteUnderAnchor({
        scrollTop: 8 * 64,
        anchorOffset: 128,
        hourHeight: 64,
        dayStartMin: 0,
      }),
    ).toBe(10 * 60);
  });

  it("offsets by a clipped day range", () => {
    expect(
      minuteUnderAnchor({
        scrollTop: 0,
        anchorOffset: 64,
        hourHeight: 64,
        dayStartMin: 7 * 60,
      }),
    ).toBe(8 * 60);
  });

  /* The whole feature in one assertion: whatever you were looking at is still
     where you were looking, at every rung, in both directions. */
  it("keeps the anchored minute exactly put, zooming in and out", () => {
    for (const to of [32, 40, 48, 56, 80, 96, 128, 192]) {
      const r = rezoom({ from: 64, to, scrollTop: 8 * 64, anchorOffset: 200 });
      expect(r.landed).toBeCloseTo(r.anchorMin, 6);
    }
  });

  it("works with a clipped day range", () => {
    const r = rezoom({
      from: 64,
      to: 128,
      scrollTop: 120,
      anchorOffset: 300,
      dayStartHour: 7,
    });
    expect(r.landed).toBeCloseTo(r.anchorMin, 6);
  });

  it("never scrolls above the top", () => {
    const r = rezoom({ from: 64, to: 32, scrollTop: 0, anchorOffset: 40 });
    expect(r.scrollTop).toBe(0);
  });

  /* Zooming out at the bottom of the day: the ideal position is past the new
     maximum, and an unclamped write is silently rejected by the scroller —
     which lands the anchor somewhere else entirely. */
  it("clamps to the new maximum when zooming out at the end of the day", () => {
    const after = createSettings({ hourHeight: 32 });
    const max = after.canvasHeight - VIEWPORT;
    const r = rezoom({
      from: 64,
      to: 32,
      scrollTop: 24 * 64 - VIEWPORT,
      anchorOffset: 300,
    });
    expect(r.scrollTop).toBeLessThanOrEqual(max);
    expect(r.scrollTop).toBeGreaterThanOrEqual(0);
  });

  it("is a no-op when the scale doesn't change", () => {
    const r = rezoom({ from: 64, to: 64, scrollTop: 512, anchorOffset: 300 });
    expect(r.scrollTop).toBe(512);
  });
});

/* ── persistence + store ──────────────────────────────────────────────────
   The suite runs in `node`, so the browser seam is stubbed explicitly here
   rather than hidden in an environment — same convention as the store tests.
   ────────────────────────────────────────────────────────────────────── */

let backing: Record<string, string>;

function stubStorage() {
  backing = {};
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => backing[k] ?? null,
    setItem: (k: string, v: string) => {
      backing[k] = v;
    },
    removeItem: (k: string) => {
      delete backing[k];
    },
  });
}

describe("persistence", () => {
  beforeEach(() => {
    stubStorage();
    resetDensityStore();
  });
  afterEach(() => vi.unstubAllGlobals());

  it("reads defaults from empty storage", () => {
    expect(readStoredDensity()).toEqual(DEFAULT_DENSITY_STATE);
  });

  it("round-trips a non-default state", () => {
    writeStoredDensity({ density: "compact", zoom: 7 });
    expect(readStoredDensity()).toEqual({ density: "compact", zoom: 7 });
  });

  /* Defaults are REMOVED rather than written, so "never chose" and "chose the
     default" are the same stored state — a future change to the default then
     reaches everyone who never expressed an opinion. */
  it("clears the keys when the value is the default", () => {
    writeStoredDensity({ density: "compact", zoom: 7 });
    writeStoredDensity(DEFAULT_DENSITY_STATE);
    expect(backing["kloq-density"]).toBeUndefined();
    expect(backing["kloq-zoom"]).toBeUndefined();
  });

  it("survives garbage in storage", () => {
    backing["kloq-density"] = "enormous";
    backing["kloq-zoom"] = "banana";
    expect(readStoredDensity()).toEqual(DEFAULT_DENSITY_STATE);
  });
});

describe("store", () => {
  beforeEach(() => {
    stubStorage();
    resetDensityStore();
  });
  afterEach(() => vi.unstubAllGlobals());

  it("notifies subscribers on a real change only", () => {
    let calls = 0;
    subscribeDensity(() => calls++);
    zoomBy(1);
    expect(calls).toBe(1);
    setDensityState({ zoom: getDensityState().zoom }); // no-op
    expect(calls).toBe(1);
    setDensity("compact");
    expect(calls).toBe(2);
  });

  it("keeps snapshot identity stable across no-op writes", () => {
    const before = getDensityState();
    setDensityState({});
    expect(getDensityState()).toBe(before);
  });

  it("persists through the store actions", () => {
    setDensity("compact");
    zoomBy(-1);
    expect(readStoredDensity()).toEqual({
      density: "compact",
      zoom: ZOOM_DEFAULT - 1,
    });
  });
});
