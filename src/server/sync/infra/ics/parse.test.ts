import { describe, expect, it } from "vitest";

import { normalizeFeedUrl } from "../../domain";
import { parseIcsFeed } from "./parse";

const FEED = [
  "BEGIN:VCALENDAR",
  "VERSION:2.0",
  "X-WR-CALNAME:Team Fixtures",
  "BEGIN:VEVENT",
  "UID:match-1@example.com",
  "DTSTAMP:20260801T120000Z",
  "LAST-MODIFIED:20260802T090000Z",
  "SUMMARY:Home vs Rovers\\, friendly",
  "DESCRIPTION:Line one\\nLine two",
  "LOCATION:Main Stadium",
  "DTSTART:20260815T140000Z",
  "DTEND:20260815T160000Z",
  "END:VEVENT",
  "BEGIN:VEVENT",
  "UID:allday-1",
  "DTSTART;VALUE=DATE:20260820",
  "DTEND;VALUE=DATE:20260822",
  "SUMMARY:Two-day break",
  "END:VEVENT",
  "BEGIN:VEVENT",
  "UID:folded-1",
  "DTSTART;TZID=Europe/London:20260901T090000",
  "DTEND;TZID=Europe/London:20260901T100000",
  "SUMMARY:A very long summary that has been fol",
  " ded across two lines",
  "END:VEVENT",
  "BEGIN:VEVENT",
  "UID:recurring-1",
  "DTSTART:20260901T090000Z",
  "RRULE:FREQ=WEEKLY",
  "SUMMARY:Weekly thing",
  "END:VEVENT",
  "BEGIN:VEVENT",
  "UID:cancelled-1",
  "DTSTART:20260901T090000Z",
  "STATUS:CANCELLED",
  "SUMMARY:Gone",
  "END:VEVENT",
  "END:VCALENDAR",
].join("\r\n");

describe("parseIcsFeed", () => {
  const feed = parseIcsFeed(FEED);

  it("reads the calendar name", () => {
    expect(feed.name).toBe("Team Fixtures");
  });

  it("parses a timed UTC event with unescaped text", () => {
    const match = feed.events.find((e) => e.externalId === "match-1@example.com")!;
    expect(match.title).toBe("Home vs Rovers, friendly");
    expect(match.description).toBe("Line one\nLine two");
    expect(match.location).toBe("Main Stadium");
    expect(match.etag).toBe("20260802T090000Z");
    expect(match.when).toEqual({
      allDay: false,
      start: "2026-08-15T14:00:00Z",
      end: "2026-08-15T16:00:00Z",
    });
  });

  it("keeps the exclusive all-day end", () => {
    const brk = feed.events.find((e) => e.externalId === "allday-1")!;
    expect(brk.when).toEqual({
      allDay: true,
      start: "2026-08-20",
      end: "2026-08-22",
    });
  });

  it("unfolds continuation lines and resolves TZID offsets (BST)", () => {
    const folded = feed.events.find((e) => e.externalId === "folded-1")!;
    expect(folded.title).toBe(
      "A very long summary that has been folded across two lines",
    );
    expect(folded.when).toEqual({
      allDay: false,
      start: "2026-09-01T09:00:00+01:00",
      end: "2026-09-01T10:00:00+01:00",
    });
  });

  it("resolves a winter TZID to the standard offset across DST", () => {
    const winter = parseIcsFeed(
      [
        "BEGIN:VCALENDAR",
        "BEGIN:VEVENT",
        "UID:w1",
        "DTSTART;TZID=Europe/London:20261210T090000",
        "DTEND;TZID=Europe/London:20261210T100000",
        "SUMMARY:Winter",
        "END:VEVENT",
        "END:VCALENDAR",
      ].join("\r\n"),
    );
    expect(winter.events[0].when).toEqual({
      allDay: false,
      start: "2026-12-10T09:00:00Z",
      end: "2026-12-10T10:00:00Z",
    });
  });

  it("skips recurring masters (counted) and drops cancellations", () => {
    expect(feed.events.some((e) => e.externalId === "recurring-1")).toBe(false);
    expect(feed.events.some((e) => e.externalId === "cancelled-1")).toBe(false);
    expect(feed.skipped).toBe(1);
    expect(feed.events).toHaveLength(3);
  });
});

describe("normalizeFeedUrl", () => {
  it("accepts https and rewrites webcal", () => {
    expect(normalizeFeedUrl("https://example.com/cal.ics")).toBe(
      "https://example.com/cal.ics",
    );
    expect(normalizeFeedUrl("webcal://example.com/cal.ics")).toBe(
      "https://example.com/cal.ics",
    );
  });

  it("rejects http, localhost, and IP literals", () => {
    expect(normalizeFeedUrl("http://example.com/cal.ics")).toBeNull();
    expect(normalizeFeedUrl("https://localhost/cal.ics")).toBeNull();
    expect(normalizeFeedUrl("https://192.168.1.1/cal.ics")).toBeNull();
    expect(normalizeFeedUrl("https://internal.corp.local/cal.ics")).toBeNull();
    expect(normalizeFeedUrl("not a url")).toBeNull();
  });
});
