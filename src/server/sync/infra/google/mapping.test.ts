import { describe, expect, it } from "vitest";

import { toExternalCalendar, toExternalChange } from "./mapping";

describe("toExternalChange", () => {
  it("maps a timed event, keeping the authored offsets", () => {
    expect(
      toExternalChange({
        id: "g1",
        etag: '"e1"',
        summary: "Standup",
        description: "daily",
        start: { dateTime: "2026-08-07T09:00:00+01:00" },
        end: { dateTime: "2026-08-07T09:30:00+01:00" },
      }),
    ).toEqual({
      kind: "upsert",
      event: {
        externalId: "g1",
        etag: '"e1"',
        title: "Standup",
        description: "daily",
        location: null,
        updatedAt: null,
        when: {
          allDay: false,
          start: "2026-08-07T09:00:00+01:00",
          end: "2026-08-07T09:30:00+01:00",
        },
      },
    });
  });

  it("maps an all-day event; Google's exclusive end passes straight through", () => {
    const change = toExternalChange({
      id: "g2",
      start: { date: "2026-08-07" },
      end: { date: "2026-08-08" },
    });
    expect(change).toMatchObject({
      kind: "upsert",
      event: {
        title: "(No title)",
        when: { allDay: true, start: "2026-08-07", end: "2026-08-08" },
      },
    });
  });

  it("maps a cancelled event to a delete", () => {
    expect(toExternalChange({ id: "g3", status: "cancelled" })).toEqual({
      kind: "delete",
      externalId: "g3",
    });
  });

  it("drops payloads without usable times", () => {
    expect(toExternalChange({ id: "g4" })).toBeNull();
    expect(
      toExternalChange({
        id: "g5",
        start: { date: "2026-08-07" },
        end: { dateTime: "2026-08-08T00:00:00Z" },
      }),
    ).toBeNull();
  });
});

describe("toExternalCalendar", () => {
  it("prefers the user's rename and maps the access role", () => {
    expect(
      toExternalCalendar({
        id: "work@group.calendar.google.com",
        summary: "Work",
        summaryOverride: "Day job",
        accessRole: "reader",
      }),
    ).toEqual({
      externalId: "work@group.calendar.google.com",
      name: "Day job",
      isPrimary: false,
      canWrite: false,
    });
  });

  it("drops deleted list entries", () => {
    expect(toExternalCalendar({ id: "x", deleted: true })).toBeNull();
  });
});
