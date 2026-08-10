import { beforeEach, describe, expect, it } from "vitest";

import { asCalendarId, asUserId } from "@/server/shared";

import {
  DEFAULT_CALENDAR_NAME,
  type Calendar,
} from "../domain";
import { createCalendar, listCalendars, renameCalendar } from "./calendars";
import {
  getPreferences,
  resolveDefaultCalendar,
  setDefaultCalendar,
  setKeymap,
  setTimeZones,
  setViewPreferences,
} from "./preferences";
import { ensureUserProvisioned } from "./provisioning";
import { type FakePorts, makeFakePorts } from "./testing/fakes";

const alice = asUserId("alice");
const mallory = asUserId("mallory");

let ports: FakePorts;

beforeEach(() => {
  ports = makeFakePorts();
});

async function mustCreate(user = alice, name = "Personal"): Promise<Calendar> {
  const r = await createCalendar(ports, user, { name });
  if (!r.ok) throw new Error(r.error.type);
  return r.value;
}

describe("createCalendar", () => {
  it("creates a native calendar owned by the caller", async () => {
    const calendar = await mustCreate();
    expect(calendar.ownerId).toBe(alice);
    expect(calendar.kind).toBe("native");
    expect(calendar.color).toBe("blue");
  });

  it("honours an explicit palette colour", async () => {
    const r = await createCalendar(ports, alice, {
      name: "Personal",
      color: "violet",
    });
    if (!r.ok) throw new Error(r.error.type);
    expect(r.value.color).toBe("violet");
  });

  it("does not persist a calendar with a blank name", async () => {
    const r = await createCalendar(ports, alice, { name: "  " });
    expect(r.ok).toBe(false);
    expect(ports.calendars.rows.size).toBe(0);
  });
});

describe("renameCalendar", () => {
  it("renames the caller's calendar", async () => {
    const calendar = await mustCreate();
    const r = await renameCalendar(ports, alice, calendar.id, "Work");
    expect(r.ok).toBe(true);
    expect(ports.calendars.rows.get(calendar.id)?.name).toBe("Work");
  });

  it("refuses another user's calendar", async () => {
    const calendar = await mustCreate(alice);
    const r = await renameCalendar(ports, mallory, calendar.id, "Mine");
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.type).toBe("CalendarNotOwned");
    expect(ports.calendars.rows.get(calendar.id)?.name).toBe("Personal");
  });

  it("reports an unknown calendar as not found", async () => {
    const r = await renameCalendar(ports, alice, asCalendarId("nope"), "X");
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.type).toBe("CalendarNotFound");
  });

  it("rejects a blank name", async () => {
    const calendar = await mustCreate();
    const r = await renameCalendar(ports, alice, calendar.id, " ");
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.type).toBe("InvalidTitle");
  });
});

describe("listCalendars", () => {
  it("lists only the caller's calendars", async () => {
    const mine = await mustCreate(alice, "Mine");
    await mustCreate(mallory, "Theirs");

    const r = await listCalendars(ports, alice);
    if (!r.ok) throw new Error(r.error.type);
    expect(r.value.map((c) => c.id)).toEqual([mine.id]);
  });

  it("is empty for a user with nothing", async () => {
    const r = await listCalendars(ports, alice);
    if (!r.ok) throw new Error(r.error.type);
    expect(r.value).toEqual([]);
  });
});

describe("preferences", () => {
  it("reads as empty for an unprovisioned user rather than missing", async () => {
    const r = await getPreferences(ports, alice);
    if (!r.ok) throw new Error(r.error.type);
    expect(r.value).toEqual({
      userId: alice,
      defaultCalendarId: null,
      onboardedAt: null,
      displayTimeZone: null,
      secondaryTimeZones: [],
      weekStartsOn: null,
      showWeekends: null,
      showDeclinedEvents: null,
      keymap: {},
    });
  });

  it("sets the default calendar", async () => {
    const calendar = await mustCreate();
    const r = await setDefaultCalendar(ports, alice, calendar.id);
    expect(r.ok).toBe(true);

    const read = await getPreferences(ports, alice);
    if (!read.ok) throw new Error(read.error.type);
    expect(read.value.defaultCalendarId).toBe(calendar.id);
  });

  it("saves and reads back the time-zone preferences", async () => {
    const r = await setTimeZones(ports, alice, "Europe/London", [
      "UTC",
      "America/Denver",
    ]);
    expect(r.ok).toBe(true);

    const read = await getPreferences(ports, alice);
    if (!read.ok) throw new Error(read.error.type);
    expect(read.value.displayTimeZone).toBe("Europe/London");
    expect(read.value.secondaryTimeZones).toEqual(["UTC", "America/Denver"]);
  });

  it("accepts an automatic display zone and dedupes secondaries", async () => {
    const r = await setTimeZones(ports, alice, null, ["UTC", "UTC"]);
    if (!r.ok) throw new Error(r.error.type);
    expect(r.value.displayTimeZone).toBeNull();
    expect(r.value.secondaryTimeZones).toEqual(["UTC"]);
  });

  it("rejects an unknown zone without writing anything", async () => {
    const r = await setTimeZones(ports, alice, "Mars/Olympus_Mons", ["UTC"]);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.type).toBe("InvalidTimeZone");
    expect(ports.preferences.rows.size).toBe(0);
  });

  it("keeps the rest of the preferences row intact", async () => {
    const calendar = await mustCreate();
    await setDefaultCalendar(ports, alice, calendar.id);
    const r = await setTimeZones(ports, alice, null, ["UTC"]);
    if (!r.ok) throw new Error(r.error.type);
    expect(r.value.defaultCalendarId).toBe(calendar.id);
  });

  it("patches the view preferences without touching the rest", async () => {
    await setTimeZones(ports, alice, "UTC", []);
    const r = await setViewPreferences(ports, alice, {
      weekStartsOn: 0,
      showWeekends: false,
    });
    if (!r.ok) throw new Error(r.error.type);
    expect(r.value.weekStartsOn).toBe(0);
    expect(r.value.showWeekends).toBe(false);
    expect(r.value.showDeclinedEvents).toBeNull(); // untouched — patch semantics
    expect(r.value.displayTimeZone).toBe("UTC");
  });

  it("returns a view preference to its default with null", async () => {
    await setViewPreferences(ports, alice, { showWeekends: false });
    const r = await setViewPreferences(ports, alice, { showWeekends: null });
    if (!r.ok) throw new Error(r.error.type);
    expect(r.value.showWeekends).toBeNull();
  });

  it("stores keymap overrides whole, including explicit unbinds", async () => {
    const r = await setKeymap(ports, alice, { today: "g", create: null });
    if (!r.ok) throw new Error(r.error.type);
    expect(r.value.keymap).toEqual({ today: "g", create: null });

    const cleared = await setKeymap(ports, alice, {});
    if (!cleared.ok) throw new Error(cleared.error.type);
    expect(cleared.value.keymap).toEqual({});
  });

  it("shape-caps a hostile keymap instead of rejecting it", async () => {
    const r = await setKeymap(ports, alice, {
      ["x".repeat(200)]: "g", // id too long — dropped
      today: "y".repeat(64), // key too long — dropped
      create: "g", // fine
    });
    if (!r.ok) throw new Error(r.error.type);
    expect(r.value.keymap).toEqual({ create: "g" });
  });

  it("refuses to point the default at another user's calendar", async () => {
    const theirs = await mustCreate(mallory);
    const r = await setDefaultCalendar(ports, alice, theirs.id);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.type).toBe("CalendarNotOwned");
    expect(ports.preferences.rows.size).toBe(0);
  });

  it("refuses an unknown calendar", async () => {
    const r = await setDefaultCalendar(ports, alice, asCalendarId("nope"));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.type).toBe("CalendarNotFound");
  });

  it("resolves the default, then the native calendar, then fails", async () => {
    const missing = await resolveDefaultCalendar(ports, alice);
    expect(missing.ok).toBe(false);
    if (!missing.ok) expect(missing.error.type).toBe("NoDefaultCalendar");

    const provisioned = await ensureUserProvisioned(ports, alice);
    if (!provisioned.ok) throw new Error(provisioned.error.type);
    const native = await resolveDefaultCalendar(ports, alice);
    if (!native.ok) throw new Error(native.error.type);
    expect(native.value).toBe(provisioned.value.calendar.id);

    const second = await mustCreate();
    await setDefaultCalendar(ports, alice, second.id);
    const chosen = await resolveDefaultCalendar(ports, alice);
    if (!chosen.ok) throw new Error(chosen.error.type);
    expect(chosen.value).toBe(second.id);
  });
});

describe("ensureUserProvisioned", () => {
  it("creates a native calendar and points preferences at it", async () => {
    const r = await ensureUserProvisioned(ports, alice);
    if (!r.ok) throw new Error(r.error.type);
    expect(r.value.calendar.name).toBe(DEFAULT_CALENDAR_NAME);
    expect(r.value.calendar.kind).toBe("native");
    expect(r.value.preferences.defaultCalendarId).toBe(r.value.calendar.id);
  });

  it("is idempotent", async () => {
    const first = await ensureUserProvisioned(ports, alice);
    const second = await ensureUserProvisioned(ports, alice);
    if (!first.ok || !second.ok) throw new Error("expected ok");
    expect(second.value.calendar.id).toBe(first.value.calendar.id);
    expect(ports.calendars.rows.size).toBe(1);
    expect(ports.preferences.rows.size).toBe(1);
  });

  it("does not clobber a rename or a chosen default", async () => {
    const first = await ensureUserProvisioned(ports, alice);
    if (!first.ok) throw new Error(first.error.type);
    await renameCalendar(ports, alice, first.value.calendar.id, "Sean");
    const second = await mustCreate(alice, "Personal");
    await setDefaultCalendar(ports, alice, second.id);

    const again = await ensureUserProvisioned(ports, alice);
    if (!again.ok) throw new Error(again.error.type);
    expect(again.value.calendar.name).toBe("Sean");
    expect(again.value.preferences.defaultCalendarId).toBe(second.id);
  });

  it("repairs a dangling default", async () => {
    const first = await ensureUserProvisioned(ports, alice);
    if (!first.ok) throw new Error(first.error.type);
    await ports.preferences.save({
      userId: alice,
      defaultCalendarId: asCalendarId("cal_gone"),
      onboardedAt: null,
      displayTimeZone: null,
      secondaryTimeZones: [],
      weekStartsOn: null,
      showWeekends: null,
      showDeclinedEvents: null,
      keymap: {},
    });

    const again = await ensureUserProvisioned(ports, alice);
    if (!again.ok) throw new Error(again.error.type);
    expect(again.value.preferences.defaultCalendarId).toBe(
      first.value.calendar.id,
    );
  });

  /**
   * The double-clicked sign-up / two-tabs case. Both calls read "no calendar"
   * before either writes one, which is the whole point: if provisioning
   * decided this by re-reading, both would create.
   *
   * The fakes make `insertPrimaryIfAbsent` atomic the way the partial unique
   * index does (see `testing/fakes.ts`), so this pins the *use case* — that it
   * routes the decision through that call rather than through `save`. The
   * Postgres half is pinned by `infra/provisioning.db.test.ts`.
   */
  it("yields one calendar when two first loads race", async () => {
    const results = await Promise.all([
      ensureUserProvisioned(ports, alice),
      ensureUserProvisioned(ports, alice),
    ]);

    for (const r of results) if (!r.ok) throw new Error(r.error.type);
    const ids = results.map((r) => (r.ok ? r.value.calendar.id : null));
    expect(ids[0]).toBe(ids[1]);
    expect(ports.calendars.rows.size).toBe(1);

    const listed = await listCalendars(ports, alice);
    if (!listed.ok) throw new Error(listed.error.type);
    expect(listed.value).toHaveLength(1);
  });

  it("survives ten simultaneous first loads", async () => {
    const results = await Promise.all(
      Array.from({ length: 10 }, () => ensureUserProvisioned(ports, alice)),
    );
    const ids = new Set(results.map((r) => (r.ok ? r.value.calendar.id : "!")));
    expect(ids.size).toBe(1);
    expect(ports.calendars.rows.size).toBe(1);
  });

  it("provisions two users independently", async () => {
    const a = await ensureUserProvisioned(ports, alice);
    const m = await ensureUserProvisioned(ports, mallory);
    if (!a.ok || !m.ok) throw new Error("expected ok");
    expect(a.value.calendar.id).not.toBe(m.value.calendar.id);

    const listed = await listCalendars(ports, alice);
    if (!listed.ok) throw new Error(listed.error.type);
    expect(listed.value).toHaveLength(1);
  });
});
