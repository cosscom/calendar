import { describe, expect, it } from "vitest";

import { asCalendarId, asUserId } from "@/server/shared";

import {
  CALENDAR_COLORS,
  DEFAULT_CALENDAR_COLOR,
  type Calendar,
  assertOwnsCalendar,
  isCalendarColor,
  makeCalendar,
  renameCalendar,
} from "./calendar";
import { isLocalOrigin, isSyncedOrigin, localOrigin } from "./origin";
import { emptyPreferences, withDefaultCalendar } from "./preferences";

const owner = asUserId("user_1");
const other = asUserId("user_2");
const id = asCalendarId("cal_1");

const build = (overrides: Partial<Calendar> = {}): Calendar => {
  const r = makeCalendar({ id, ownerId: owner, name: "Work", ...overrides });
  if (!r.ok) throw new Error(r.error.type);
  return r.value;
};

describe("makeCalendar", () => {
  it("defaults to a native calendar in the default colour", () => {
    const c = build();
    expect(c.kind).toBe("native");
    expect(c.color).toBe(DEFAULT_CALENDAR_COLOR);
  });

  it("trims the name", () => {
    expect(build({ name: "  Work  " }).name).toBe("Work");
  });

  it("rejects a blank name", () => {
    const r = makeCalendar({ id, ownerId: owner, name: "   " });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.type).toBe("InvalidTitle");
  });

  it("refuses to construct a mirrored calendar (milestone 3 owns those)", () => {
    const r = makeCalendar({
      id,
      ownerId: owner,
      name: "Work",
      kind: "mirrored",
    });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.type).toBe("UnsupportedCalendarKind");
  });

  it("accepts every palette key the component knows and nothing else", () => {
    for (const color of CALENDAR_COLORS) {
      expect(isCalendarColor(color)).toBe(true);
      expect(build({ color }).color).toBe(color);
    }
    expect(isCalendarColor("chartreuse")).toBe(false);
  });
});

describe("renameCalendar", () => {
  it("renames and trims", () => {
    const r = renameCalendar(build(), "  Personal ");
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.value.name).toBe("Personal");
  });

  it("rejects a blank name", () => {
    expect(renameCalendar(build(), " ").ok).toBe(false);
  });

  it("does not mutate the input", () => {
    const c = build();
    renameCalendar(c, "Personal");
    expect(c.name).toBe("Work");
  });
});

describe("assertOwnsCalendar", () => {
  it("accepts the owner", () => {
    expect(assertOwnsCalendar(build(), owner).ok).toBe(true);
  });

  it("rejects anyone else", () => {
    const r = assertOwnsCalendar(build(), other);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.type).toBe("CalendarNotOwned");
  });
});

describe("EventOrigin", () => {
  it("guards local", () => {
    expect(isLocalOrigin(localOrigin())).toBe(true);
    expect(isSyncedOrigin(localOrigin())).toBe(false);
  });

  it("guards synced and narrows to its provider fields", () => {
    const o = {
      type: "synced",
      provider: "google",
      externalId: "g_1",
      etag: null,
    } as const;
    expect(isSyncedOrigin(o)).toBe(true);
    if (isSyncedOrigin(o)) expect(o.externalId).toBe("g_1");
  });
});

describe("UserPreferences", () => {
  it("starts with no default calendar", () => {
    expect(emptyPreferences(owner).defaultCalendarId).toBeNull();
  });

  it("sets and clears the default without mutating", () => {
    const p = emptyPreferences(owner);
    const set = withDefaultCalendar(p, id);
    expect(set.defaultCalendarId).toBe(id);
    expect(p.defaultCalendarId).toBeNull();
    expect(withDefaultCalendar(set, null).defaultCalendarId).toBeNull();
  });
});
