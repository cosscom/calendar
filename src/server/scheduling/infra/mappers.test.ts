import { describe, expect, it } from "vitest";

import { asCalendarId, asEventId, asUserId } from "@/server/shared";

import { type Event } from "../domain";
import { offsetOf, toEvent, toEventRow, withOffset } from "./mappers";
import { type EventRow } from "./schema";

const base = {
  id: asEventId("evt_1"),
  calendarId: asCalendarId("cal_1"),
  ownerId: asUserId("user_1"),
  title: "Standup",
  origin: { type: "local" } as const,
};

/** Row shape a `SELECT` would produce, given what `toEventRow` writes. */
const asRow = (event: Event): EventRow => ({
  ...toEventRow(event),
  description: toEventRow(event).description ?? null,
  color: toEventRow(event).color ?? null,
  deletedAt: null,
  createdAt: new Date(),
  updatedAt: new Date(),
}) as EventRow;

const roundTrip = (event: Event): Event => toEvent(asRow(event));

describe("instant offsets", () => {
  it("reads the offset an instant was authored with", () => {
    expect(offsetOf("2026-08-07T09:00:00+01:00")).toBe("+01:00");
    expect(offsetOf("2026-08-07T09:00:00Z")).toBe("Z");
    expect(offsetOf("2026-08-07T09:00:00-05:30")).toBe("-05:30");
  });

  it("renders a stored instant back in its authored offset", () => {
    const at = new Date("2026-08-07T08:00:00Z");
    expect(withOffset(at, "+01:00")).toBe("2026-08-07T09:00:00+01:00");
    expect(withOffset(at, "-05:00")).toBe("2026-08-07T03:00:00-05:00");
    expect(withOffset(at, "Z")).toBe("2026-08-07T08:00:00Z");
    expect(withOffset(at, null)).toBe("2026-08-07T08:00:00Z");
  });

  it("handles a half-hour offset", () => {
    expect(withOffset(new Date("2026-08-07T08:00:00Z"), "+05:30")).toBe(
      "2026-08-07T13:30:00+05:30",
    );
  });
});

describe("event row mapping", () => {
  it("round-trips a timed event byte-for-byte", () => {
    const event: Event = {
      ...base,
      allDay: false,
      start: "2026-08-07T09:00:00+01:00",
      end: "2026-08-07T10:00:00+01:00",
      description: "notes",
      color: "rose",
    };
    expect(roundTrip(event)).toEqual(event);
  });

  it("round-trips an all-day event, exclusive end intact", () => {
    const event: Event = {
      ...base,
      allDay: true,
      start: "2026-08-07",
      end: "2026-08-08",
    };
    const row = asRow(event);
    // Stored at UTC midnight — see the storage note in schema.ts.
    expect(row.startAt.toISOString()).toBe("2026-08-07T00:00:00.000Z");
    expect(row.endAt.toISOString()).toBe("2026-08-08T00:00:00.000Z");
    expect(roundTrip(event)).toEqual(event);
  });

  it("round-trips a cross-midnight timed event", () => {
    const event: Event = {
      ...base,
      allDay: false,
      start: "2026-08-07T23:30:00Z",
      end: "2026-08-08T00:30:00Z",
    };
    expect(roundTrip(event)).toEqual(event);
  });

  it("stores a local origin as null provider columns", () => {
    const row = asRow({ ...base, allDay: true, start: "2026-08-07", end: "2026-08-08" });
    expect(row.provider).toBeNull();
    expect(row.externalId).toBeNull();
    expect(row.deletedAt).toBeNull();
  });

  it("round-trips a synced origin", () => {
    const event: Event = {
      ...base,
      origin: {
        type: "synced",
        provider: "google",
        externalId: "g_1",
        etag: '"abc"',
      },
      allDay: false,
      start: "2026-08-07T09:00:00Z",
      end: "2026-08-07T10:00:00Z",
    };
    expect(roundTrip(event)).toEqual(event);
  });

  it("omits absent optional fields rather than materialising nulls", () => {
    const event: Event = {
      ...base,
      allDay: false,
      start: "2026-08-07T09:00:00Z",
      end: "2026-08-07T10:00:00Z",
    };
    const back = roundTrip(event);
    expect("description" in back).toBe(false);
    expect("color" in back).toBe(false);
  });
});
