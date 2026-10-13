import { afterEach, describe, expect, it, vi } from "vitest";
import {
  buildClipboardPayload,
  eventsToICS,
  eventsToText,
  looksLikeICS,
  parseClipboardEvents,
  readEventsFromClipboard,
  rebaseEvents,
  writeEventsToClipboard,
} from "./clipboard";
import {
  formatInstant,
  parseInstant,
  wallMinutesBetween,
  type CalEvent,
} from "./calendar-types";

/* Instants are built from real local `Date`s so the tests agree with the
   runner's zone the same way the app agrees with the browser's — asserting a
   hardcoded `+01:00` would only pass in London. */
const at = (
  y: number,
  m: number,
  d: number,
  h: number,
  min = 0,
): string => formatInstant(new Date(y, m - 1, d, h, min, 0, 0));

const timed = (
  id: string,
  start: string,
  end: string,
  extra: Partial<CalEvent> = {},
): CalEvent =>
  ({ id, title: id, color: "blue", start, end, ...extra }) as CalEvent;

const allDay = (id: string, start: string, end: string): CalEvent => ({
  id,
  title: id,
  color: "rose",
  allDay: true,
  start,
  end,
});

/** Lines of an ICS document, unfolded enough for coarse assertions. */
const lines = (ics: string) => ics.split("\r\n");
const count = (ics: string, needle: string) =>
  lines(ics).filter((l) => l === needle).length;

describe("eventsToICS", () => {
  const a = timed("a", at(2026, 8, 7, 9), at(2026, 8, 7, 10), { title: "Standup" });
  const b = timed("b", at(2026, 8, 7, 13), at(2026, 8, 7, 14), { title: "Review" });

  it("returns an empty string for an empty selection", () => {
    expect(eventsToICS([])).toBe("");
  });

  it("wraps N events in ONE VCALENDAR", () => {
    const ics = eventsToICS([a, b]);
    expect(count(ics, "BEGIN:VCALENDAR")).toBe(1);
    expect(count(ics, "END:VCALENDAR")).toBe(1);
    expect(count(ics, "BEGIN:VEVENT")).toBe(2);
    expect(count(ics, "END:VEVENT")).toBe(2);
  });

  it("keeps every event's identity and summary", () => {
    const ics = eventsToICS([a, b]);
    expect(ics).toContain("UID:a@kloq");
    expect(ics).toContain("UID:b@kloq");
    expect(ics).toContain("SUMMARY:Standup");
    expect(ics).toContain("SUMMARY:Review");
  });

  it("emits CRLF line endings and a trailing CRLF", () => {
    const ics = eventsToICS([a]);
    expect(ics.endsWith("END:VCALENDAR\r\n")).toBe(true);
    expect(ics).not.toMatch(/[^\r]\n/);
  });

  it("carries the all-day exclusive DTEND straight through", () => {
    const ics = eventsToICS([allDay("ooo", "2026-08-06", "2026-08-08")]);
    expect(ics).toContain("DTSTART;VALUE=DATE:20260806");
    expect(ics).toContain("DTEND;VALUE=DATE:20260808");
  });

  it("honours a custom PRODID once, not once per event", () => {
    const ics = eventsToICS([a, b], { prodId: "acme" });
    expect(count(ics, "PRODID:-//acme//EN")).toBe(1);
  });

  it("escapes text rather than emitting a broken line", () => {
    const ics = eventsToICS([
      timed("x", at(2026, 8, 7, 9), at(2026, 8, 7, 10), {
        title: "Lunch; with, Sam",
      }),
    ]);
    expect(ics).toContain("SUMMARY:Lunch\\; with\\, Sam");
  });

  it("round-trips back through parseICS", () => {
    const back = parseClipboardEvents(eventsToICS([a, b]));
    expect(back.map((e) => e.title)).toEqual(["Standup", "Review"]);
    expect(wallMinutesBetween(back[0]!.start, back[0]!.end)).toBe(60);
  });
});

describe("eventsToText", () => {
  it("is empty for an empty selection", () => {
    expect(eventsToText([])).toBe("");
  });

  it("uses the injected formatter verbatim, one block per event", () => {
    expect(
      eventsToText([timed("a", at(2026, 8, 7, 9), at(2026, 8, 7, 10)), timed("b", at(2026, 8, 7, 11), at(2026, 8, 7, 12))], {
        formatEvent: (e) => `<${e.id}>`,
      }),
    ).toBe("<a>\n\n<b>");
  });

  it("leads with the title and falls back to Untitled", () => {
    const text = eventsToText(
      [timed("a", at(2026, 8, 7, 9), at(2026, 8, 7, 10), { title: "" })],
      { locale: "en-GB", hour12: false },
    );
    expect(text.split("\n")[0]).toBe("Untitled");
  });

  it("renders a same-day range as one dated line", () => {
    const text = eventsToText(
      [timed("a", at(2026, 8, 7, 9, 30), at(2026, 8, 7, 10), { title: "Standup" })],
      { locale: "en-GB", hour12: false },
    );
    expect(text).toBe("Standup\nFri, 7 Aug 2026 · 9:30 – 10:00");
  });

  it("dates BOTH ends when an event crosses midnight", () => {
    const text = eventsToText(
      [timed("a", at(2026, 8, 7, 23), at(2026, 8, 8, 1), { title: "Deploy" })],
      { locale: "en-GB", hour12: false },
    );
    expect(text).toBe("Deploy\nFri, 7 Aug 2026 23:00 – Sat, 8 Aug 2026 1:00");
  });

  it("says 'all day' and prints the INCLUSIVE last day", () => {
    const text = eventsToText([allDay("ooo", "2026-08-06", "2026-08-08")], {
      locale: "en-GB",
    });
    // stored end is the 8th, exclusive — a human reads "6th to 7th"
    expect(text).toBe("ooo\nThu, 6 Aug 2026 – Fri, 7 Aug 2026 · all day");
  });

  it("collapses a one-day all-day event to a single date", () => {
    expect(
      eventsToText([allDay("day", "2026-08-06", "2026-08-07")], {
        locale: "en-GB",
      }),
    ).toBe("day\nThu, 6 Aug 2026 · all day");
  });

  it("appends location and meeting link when present — the email case", () => {
    const text = eventsToText(
      [
        timed("a", at(2026, 8, 7, 9), at(2026, 8, 7, 10), {
          title: "Interview",
          location: "Room 4",
          meetingUrl: "https://meet.example/abc",
        }),
      ],
      { locale: "en-GB", hour12: false },
    );
    expect(text.split("\n").slice(2)).toEqual([
      "Room 4",
      "https://meet.example/abc",
    ]);
  });

  it("prints an unparseable instant rather than 'Invalid Date'", () => {
    const text = eventsToText([timed("a", "not-a-date", "also-not")], {
      locale: "en-GB",
    });
    expect(text).toBe("a\nnot-a-date");
  });
});

describe("looksLikeICS / parseClipboardEvents", () => {
  it("recognises a calendar and a bare VEVENT", () => {
    expect(looksLikeICS("BEGIN:VCALENDAR")).toBe(true);
    expect(looksLikeICS("begin:vevent")).toBe(true);
  });

  it("does not recognise prose", () => {
    expect(looksLikeICS("lunch with sam tomorrow at 1pm")).toBe(false);
    expect(looksLikeICS("")).toBe(false);
  });

  it("refuses to invent an event from arbitrary text", () => {
    expect(parseClipboardEvents("lunch with sam tomorrow")).toEqual([]);
    expect(parseClipboardEvents("")).toEqual([]);
  });

  it("parses a hand-written .ics snippet", () => {
    const events = parseClipboardEvents(
      [
        "BEGIN:VCALENDAR",
        "VERSION:2.0",
        "BEGIN:VEVENT",
        "UID:external-1",
        "DTSTART:20260807T090000",
        "DTEND:20260807T100000",
        "SUMMARY:From a colleague",
        "END:VEVENT",
        "END:VCALENDAR",
      ].join("\r\n"),
    );
    expect(events).toHaveLength(1);
    expect(events[0]!.title).toBe("From a colleague");
    expect(wallMinutesBetween(events[0]!.start, events[0]!.end)).toBe(60);
  });

  it("mints fresh ids so pasting a copy is a duplicate, not an update", () => {
    const ics = eventsToICS([timed("a", at(2026, 8, 7, 9), at(2026, 8, 7, 10))]);
    const first = parseClipboardEvents(ics);
    const second = parseClipboardEvents(ics);
    expect(first[0]!.id).not.toBe("a");
    expect(first[0]!.id).not.toBe(second[0]!.id);
  });

  it("never throws on malformed input", () => {
    expect(() => parseClipboardEvents("BEGIN:VCALENDAR\r\nnonsense")).not.toThrow();
  });
});

describe("rebaseEvents", () => {
  const nine = at(2026, 8, 7, 9);
  const ten = at(2026, 8, 7, 10);
  const eleven = at(2026, 8, 7, 11);
  const noon = at(2026, 8, 7, 12);
  let seq = 0;
  const ids = () => `paste-${++seq}`;

  it("returns nothing for an empty set", () => {
    expect(rebaseEvents([], { target: nine })).toEqual([]);
  });

  it("returns nothing for an unparseable target", () => {
    expect(
      rebaseEvents([timed("a", nine, ten)], { target: "nope" }),
    ).toEqual([]);
  });

  it("moves a single event's start onto the target and keeps its duration", () => {
    const [out] = rebaseEvents([timed("a", nine, ten)], {
      target: at(2026, 8, 9, 14),
      newId: ids,
    });
    expect(out!.start).toBe(at(2026, 8, 9, 14));
    expect(wallMinutesBetween(out!.start, out!.end)).toBe(60);
  });

  it("preserves relative offsets across a multi-event paste", () => {
    const out = rebaseEvents([timed("a", nine, ten), timed("b", eleven, noon)], {
      target: at(2026, 8, 7, 14),
      newId: ids,
    });
    expect(out.map((e) => e.start)).toEqual([
      at(2026, 8, 7, 14),
      at(2026, 8, 7, 16),
    ]);
  });

  it("anchors on the EARLIEST event, whatever order they arrive in", () => {
    const out = rebaseEvents([timed("b", eleven, noon), timed("a", nine, ten)], {
      target: at(2026, 8, 7, 14),
      newId: ids,
    });
    expect(out.map((e) => e.title)).toEqual(["a", "b"]);
    expect(out[0]!.start).toBe(at(2026, 8, 7, 14));
  });

  it("mints a fresh id per event and never reuses the source's", () => {
    const out = rebaseEvents([timed("a", nine, ten), timed("b", eleven, noon)], {
      target: nine,
      newId: ids,
    });
    expect(new Set(out.map((e) => e.id)).size).toBe(2);
    expect(out.map((e) => e.id)).not.toContain("a");
  });

  it("carries the rest of the model across unchanged", () => {
    const [out] = rebaseEvents(
      [
        timed("a", nine, ten, {
          color: "amber",
          location: "Room 4",
          attendees: [{ email: "sam@example.com" }],
          busy: false,
        }),
      ],
      { target: noon, newId: ids },
    );
    expect(out!.color).toBe("amber");
    expect(out!.location).toBe("Room 4");
    expect(out!.attendees).toEqual([{ email: "sam@example.com" }]);
    expect(out!.busy).toBe(false);
  });

  it("applies a title suffix when asked", () => {
    const [out] = rebaseEvents([timed("a", nine, ten, { title: "Standup" })], {
      target: noon,
      titleSuffix: " (copy)",
      newId: ids,
    });
    expect(out!.title).toBe("Standup (copy)");
  });

  it("a DATE-ONLY target keeps the time of day and moves only the date", () => {
    const out = rebaseEvents([timed("a", nine, ten), timed("b", eleven, noon)], {
      target: "2026-08-12",
      newId: ids,
    });
    expect(out.map((e) => e.start)).toEqual([
      at(2026, 8, 12, 9),
      at(2026, 8, 12, 11),
    ]);
  });

  it("keeps a multi-DAY offset under a date-only target", () => {
    const out = rebaseEvents(
      [timed("a", nine, ten), timed("b", at(2026, 8, 9, 15), at(2026, 8, 9, 16))],
      { target: "2026-09-01", newId: ids },
    );
    expect(out.map((e) => e.start)).toEqual([
      at(2026, 9, 1, 9),
      at(2026, 9, 3, 15),
    ]);
  });

  it("shifts an all-day span by whole days and rebuilds its exclusive end", () => {
    const [out] = rebaseEvents([allDay("ooo", "2026-08-06", "2026-08-08")], {
      target: "2026-09-01",
      newId: ids,
    });
    expect(out!.start).toBe("2026-09-01");
    expect(out!.end).toBe("2026-09-03"); // still a 2-day span
    expect(out!.allDay).toBe(true);
  });

  it("gives a backwards or missing all-day end a one-day span", () => {
    const [out] = rebaseEvents([allDay("bad", "2026-08-06", "2026-08-01")], {
      target: "2026-09-01",
      newId: ids,
    });
    expect(out!.end).toBe("2026-09-02");
  });

  it("mixes all-day and timed events against one anchor", () => {
    const out = rebaseEvents(
      [timed("a", nine, ten), allDay("banner", "2026-08-08", "2026-08-09")],
      { target: at(2026, 8, 20, 9), newId: ids },
    );
    expect(out[0]!.start).toBe(at(2026, 8, 20, 9));
    expect(out[1]!.start).toBe("2026-08-21");
  });

  it("drops events whose start can't be parsed rather than emitting NaN", () => {
    const out = rebaseEvents([timed("bad", "nope", "nope"), timed("a", nine, ten)], {
      target: noon,
      newId: ids,
    });
    expect(out.map((e) => e.title)).toEqual(["a"]);
  });

  it("is idempotent when the target IS the anchor", () => {
    const out = rebaseEvents([timed("a", nine, ten), timed("b", eleven, noon)], {
      target: nine,
      newId: ids,
    });
    expect(out.map((e) => e.start)).toEqual([nine, eleven]);
    expect(out.map((e) => e.end)).toEqual([ten, noon]);
  });

  it("keeps durations in WALL-CLOCK minutes, not elapsed ms", () => {
    // 90 minutes, pasted three weeks out — still 90 minutes whatever DST did
    const [out] = rebaseEvents(
      [timed("a", at(2026, 3, 1, 9), at(2026, 3, 1, 10, 30))],
      { target: at(2026, 4, 1, 9), newId: ids },
    );
    expect(wallMinutesBetween(out!.start, out!.end)).toBe(90);
    expect(parseInstant(out!.start)).not.toBeNaN();
  });
});

describe("buildClipboardPayload", () => {
  it("carries a copy of the events plus both serialisations", () => {
    const events = [timed("a", at(2026, 8, 7, 9), at(2026, 8, 7, 10), { title: "Standup" })];
    const payload = buildClipboardPayload(events, { locale: "en-GB", hour12: false });
    expect(payload.events).not.toBe(events);
    expect(payload.events).toEqual(events);
    expect(payload.ics).toContain("BEGIN:VEVENT");
    expect(payload.text).toContain("Standup");
  });

  it("is empty in every flavour for an empty selection", () => {
    const payload = buildClipboardPayload([]);
    expect(payload).toEqual({ events: [], ics: "", text: "" });
  });
});

describe("the system clipboard: a readable summary plus the calendar", () => {
  const events = [timed("a", at(2026, 8, 7, 9), at(2026, 8, 7, 10), { title: "Standup" })];
  const REAL = "text/calendar";
  const WEB = "web text/calendar";

  /** Records what was written and hands it back to `read`. `supports: null` is a browser without the method. */
  const fakeClipboard = (opts: { supports: string[] | null; accepts?: string[] }) => {
    const accepts = opts.accepts ?? opts.supports ?? [];
    const writes: Record<string, string>[] = [];
    const writeText = vi.fn(async (text: string) => void text);
    class Item {
      static supports = opts.supports
        ? (t: string) => t === "text/plain" || opts.supports!.includes(t)
        : undefined;
      readonly types: string[];
      constructor(readonly parts: Record<string, Blob>) {
        this.types = Object.keys(parts);
      }
      getType = async (t: string) => this.parts[t];
    }
    let held: Item[] = [];
    vi.stubGlobal("ClipboardItem", Item);
    vi.stubGlobal("navigator", {
      clipboard: {
        writeText,
        write: async ([item]: Item[]) => {
          const refused = item.types.find((t) => t !== "text/plain" && !accepts.includes(t));
          if (refused) throw new Error(`Type ${refused} not supported on write`);
          const flat: Record<string, string> = {};
          for (const t of item.types) flat[t] = await item.parts[t].text();
          writes.push(flat);
          held = [item];
        },
        read: async () => held,
      },
    });
    const hold = (parts: Record<string, string>) => {
      held = [new Item(Object.fromEntries(Object.entries(parts).map(([t, data]) => [t, new Blob([data], { type: t })])))];
    };
    return { writes, writeText, hold };
  };

  afterEach(() => vi.unstubAllGlobals());

  it.each([
    ["only the web type is supported (Chromium)", [WEB], WEB],
    ["`text/calendar` is supported", [REAL], REAL],
    ["both are supported", [REAL, WEB], REAL],
  ])("writes the summary as plain text and the iCalendar in one calendar flavour when %s", async (_, supports, flavour) => {
    const { writes, writeText } = fakeClipboard({ supports });
    expect(await writeEventsToClipboard(events)).toBe("rich");
    expect(writes).toHaveLength(1);
    expect(Object.keys(writes[0]).sort()).toEqual(["text/plain", flavour].sort());
    expect(writes[0]["text/plain"]).toContain("Standup");
    expect(looksLikeICS(writes[0]["text/plain"])).toBe(false);
    expect(looksLikeICS(writes[0][flavour])).toBe(true);
    expect(writeText).not.toHaveBeenCalled();
  });

  it("writes only the summary when neither calendar flavour is supported", async () => {
    const { writes, writeText } = fakeClipboard({ supports: [] });
    expect(await writeEventsToClipboard(events)).toBe("text");
    expect(writes).toEqual([]);
    expect(writeText).toHaveBeenCalledTimes(1);
    expect(writeText.mock.calls[0][0]).toContain("Standup");
    expect(looksLikeICS(writeText.mock.calls[0][0])).toBe(false);
  });

  it.each([
    ["accepts `text/calendar`", [REAL, WEB], REAL],
    ["rejects `text/calendar`", [WEB], WEB],
  ])("tries each spelling in turn without `supports`, on a browser that %s", async (_, accepts, flavour) => {
    const { writes } = fakeClipboard({ supports: null, accepts });
    expect(await writeEventsToClipboard(events)).toBe("rich");
    expect(writes).toHaveLength(1);
    expect(Object.keys(writes[0]).sort()).toEqual(["text/plain", flavour].sort());
  });

  it("writes only the summary when there is no ClipboardItem", async () => {
    const writeText = vi.fn(async (text: string) => void text);
    vi.stubGlobal("ClipboardItem", undefined);
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    expect(await writeEventsToClipboard(events)).toBe("text");
    const text = writeText.mock.calls[0][0];
    expect(text).toContain("Standup");
    expect(looksLikeICS(text)).toBe(false);
  });

  it.each([[REAL], [WEB]])("pastes its own copy back from %s, not from the summary", async (flavour) => {
    fakeClipboard({ supports: [flavour] });
    await writeEventsToClipboard(events);
    const back = await readEventsFromClipboard();
    expect(back.source).toBe("system");
    expect(back.events.map((e) => e.title)).toEqual(["Standup"]);
    expect(back.events[0].id).not.toBe("a");
  });

  it("prefers the calendar flavour to iCalendar-looking plain text and to its own buffer", async () => {
    const ics = (title: string) =>
      eventsToICS([timed(title, at(2026, 8, 7, 9), at(2026, 8, 7, 10))]);
    for (const flavour of [REAL, WEB]) {
      const { hold } = fakeClipboard({ supports: [] });
      await writeEventsToClipboard(events);
      hold({ "text/plain": ics("Plain"), [flavour]: ics("Calendar") });
      const back = await readEventsFromClipboard();
      expect(back.source, flavour).toBe("system");
      expect(back.events.map((e) => e.title), flavour).toEqual(["Calendar"]);
    }
    const { hold } = fakeClipboard({ supports: [] });
    hold({ [WEB]: ics("Web"), [REAL]: ics("Real") });
    expect((await readEventsFromClipboard()).events.map((e) => e.title)).toEqual(["Real"]);
  });

  it("falls back to its own buffer when the system clipboard holds no calendar", async () => {
    const { hold } = fakeClipboard({ supports: [] });
    await writeEventsToClipboard(events);
    hold({ "text/plain": "Standup\nFri 7 Aug" });
    const back = await readEventsFromClipboard();
    expect(back.source).toBe("internal");
    expect(back.events.map((e) => e.title)).toEqual(["Standup"]);
    expect(back.events[0].id).not.toBe("a");
  });
});
