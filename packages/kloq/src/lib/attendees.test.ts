import { describe, expect, it } from "vitest";
import {
  addAttendee,
  addAttendees,
  attendeeLabel,
  avatarHue,
  cycleStatus,
  emailKey,
  findAttendee,
  isOrganizer,
  organizerOf,
  RSVP_CHOICES,
  setAttendeeOptional,
  setAttendeeStatus,
  toggleAttendeeOptional,
  initialsFor,
  isJoinableUrl,
  isValidEmail,
  parseAttendee,
  removeAttendee,
  shortUrl,
  splitAttendeeInput,
  summarize,
  summaryLabel,
} from "./attendees";
import type { Attendee } from "./calendar-types";

describe("isValidEmail", () => {
  it.each([
    "sam@acme.com",
    "sam.rivera+cal@acme.co.uk",
    "  padded@acme.com  ",
    "a@b.io",
  ])("accepts %s", (v) => {
    expect(isValidEmail(v)).toBe(true);
  });

  it.each(["", "sam", "sam@", "@acme.com", "sam@acme", "sam @acme.com", "a@b.c", "sam,x@acme.com"])(
    "rejects %s",
    (v) => {
      expect(isValidEmail(v)).toBe(false);
    },
  );
});

describe("parseAttendee", () => {
  it("parses a bare address as pending", () => {
    expect(parseAttendee("sam@acme.com")).toEqual({
      email: "sam@acme.com",
      status: "pending",
    });
  });

  it("parses a display-name form", () => {
    expect(parseAttendee("Sam Rivera <sam@acme.com>")).toEqual({
      email: "sam@acme.com",
      name: "Sam Rivera",
      status: "pending",
    });
  });

  it("strips quotes around the display name", () => {
    expect(parseAttendee('"Sam Rivera" <sam@acme.com>')?.name).toBe("Sam Rivera");
  });

  it("omits an empty display name", () => {
    expect(parseAttendee("<sam@acme.com>")).toEqual({
      email: "sam@acme.com",
      status: "pending",
    });
  });

  it("returns null for junk", () => {
    expect(parseAttendee("nope")).toBeNull();
    expect(parseAttendee("Sam Rivera <nope>")).toBeNull();
    expect(parseAttendee("   ")).toBeNull();
  });
});

describe("splitAttendeeInput", () => {
  it("splits on commas, semicolons and newlines, trimming blanks", () => {
    expect(splitAttendeeInput("a@x.com, b@x.com;\n c@x.com,,")).toEqual([
      "a@x.com",
      "b@x.com",
      "c@x.com",
    ]);
  });
});

describe("addAttendee / addAttendees / removeAttendee", () => {
  const list: Attendee[] = [{ email: "sam@acme.com", status: "accepted" }];

  it("appends to an undefined list", () => {
    expect(addAttendee(undefined, "sam@acme.com")).toEqual([
      { email: "sam@acme.com", status: "pending" },
    ]);
  });

  it("rejects a duplicate regardless of case", () => {
    expect(addAttendee(list, "SAM@ACME.COM")).toBeNull();
  });

  it("rejects an unparseable entry", () => {
    expect(addAttendee(list, "nope")).toBeNull();
  });

  it("does not mutate the input list", () => {
    addAttendee(list, "kai@acme.com");
    expect(list).toHaveLength(1);
  });

  it("adds every valid entry in a pasted blob and skips the rest", () => {
    expect(addAttendees(list, "kai@acme.com, nope, sam@acme.com, ada@acme.com")).toEqual([
      { email: "sam@acme.com", status: "accepted" },
      { email: "kai@acme.com", status: "pending" },
      { email: "ada@acme.com", status: "pending" },
    ]);
  });

  it("returns null when a blob adds nothing", () => {
    expect(addAttendees(list, "nope, sam@acme.com")).toBeNull();
  });

  it("removes case-insensitively and tolerates undefined", () => {
    expect(removeAttendee(list, "Sam@Acme.com")).toEqual([]);
    expect(removeAttendee(undefined, "sam@acme.com")).toEqual([]);
  });
});

describe("initialsFor", () => {
  it.each([
    [{ email: "x@y.com", name: "Sam Rivera" }, "SR"],
    [{ email: "x@y.com", name: "Sam Rivera Cruz" }, "SR"],
    [{ email: "x@y.com", name: "sam" }, "SA"],
    [{ email: "sam.rivera@acme.com" }, "SR"],
    [{ email: "sam_rivera@acme.com" }, "SR"],
    [{ email: "sam-rivera@acme.com" }, "SR"],
    [{ email: "sam+cal@acme.com" }, "SC"],
    [{ email: "sam@acme.com" }, "SA"],
    [{ email: "s@acme.com" }, "S"],
  ])("%o → %s", (a, expected) => {
    expect(initialsFor(a)).toBe(expected);
  });

  it("prefers the name over the address", () => {
    expect(initialsFor({ email: "zz@acme.com", name: "Ada Lovelace" })).toBe("AL");
  });

  it("falls back to ? when there is nothing to read", () => {
    expect(initialsFor({ email: "" })).toBe("?");
    expect(initialsFor({ email: "!!!@acme.com" })).toBe("?");
  });
});

describe("attendeeLabel", () => {
  it("prefers a non-blank name", () => {
    expect(attendeeLabel({ email: "s@acme.com", name: "Sam" })).toBe("Sam");
    expect(attendeeLabel({ email: "s@acme.com", name: "  " })).toBe("s@acme.com");
    expect(attendeeLabel({ email: "s@acme.com" })).toBe("s@acme.com");
  });
});

describe("avatarHue", () => {
  it("is deterministic and case-insensitive", () => {
    expect(avatarHue("sam@acme.com")).toBe(avatarHue("SAM@Acme.com"));
  });

  it("stays in range and separates addresses", () => {
    const hues = ["a@x.com", "b@x.com", "c@x.com", "d@x.com"].map(avatarHue);
    for (const h of hues) {
      expect(h).toBeGreaterThanOrEqual(0);
      expect(h).toBeLessThan(360);
      expect(Number.isInteger(h)).toBe(true);
    }
    expect(new Set(hues).size).toBeGreaterThan(1);
  });

  it("handles an empty string", () => {
    expect(avatarHue("")).toBeGreaterThanOrEqual(0);
  });
});

describe("emailKey", () => {
  it("trims and lowercases", () => {
    expect(emailKey("  Sam@Acme.COM ")).toBe("sam@acme.com");
  });
});

describe("summarize / summaryLabel", () => {
  const list: Attendee[] = [
    { email: "a@x.com", status: "accepted" },
    { email: "b@x.com", status: "accepted" },
    { email: "c@x.com", status: "declined" },
    { email: "d@x.com" }, // absent status counts as pending
  ];

  it("counts by status, defaulting to pending", () => {
    expect(summarize(list)).toEqual({
      total: 4,
      accepted: 2,
      declined: 1,
      tentative: 0,
      pending: 1,
    });
  });

  it("handles undefined", () => {
    expect(summarize(undefined).total).toBe(0);
    expect(summaryLabel(undefined)).toBe("No guests");
    expect(summaryLabel([])).toBe("No guests");
  });

  it("builds a compact label", () => {
    expect(summaryLabel(list)).toBe("4 guests · 2 yes, 1 no");
    expect(summaryLabel([{ email: "a@x.com" }])).toBe("1 guest");
    expect(summaryLabel([{ email: "a@x.com", status: "tentative" }])).toBe(
      "1 guest · 1 maybe",
    );
  });
});

describe("cycleStatus", () => {
  it("walks pending → accepted → tentative → declined → pending", () => {
    expect(cycleStatus(undefined)).toBe("accepted");
    expect(cycleStatus("pending")).toBe("accepted");
    expect(cycleStatus("accepted")).toBe("tentative");
    expect(cycleStatus("tentative")).toBe("declined");
    expect(cycleStatus("declined")).toBe("pending");
  });
});

describe("isJoinableUrl / shortUrl", () => {
  it("accepts absolute http(s) links only", () => {
    expect(isJoinableUrl("https://meet.google.com/abc-defg")).toBe(true);
    expect(isJoinableUrl("  http://zoom.us/j/1  ")).toBe(true);
    expect(isJoinableUrl("meet.google.com/abc")).toBe(false);
    expect(isJoinableUrl("javascript:alert(1)")).toBe(false);
    expect(isJoinableUrl("")).toBe(false);
    expect(isJoinableUrl(undefined)).toBe(false);
  });

  it("strips the scheme and trailing slash for display", () => {
    expect(shortUrl("https://meet.google.com/abc-defg")).toBe("meet.google.com/abc-defg");
    expect(shortUrl("https://zoom.us/")).toBe("zoom.us");
    expect(shortUrl("not a url")).toBe("not a url");
  });
});

/* ── RSVP & roles ─────────────────────────────────────────────────────── */

describe("findAttendee", () => {
  const list: Attendee[] = [
    { email: "Sam@Acme.com", name: "Sam" },
    { email: "mo@acme.com" },
  ];

  it("matches case-insensitively", () => {
    expect(findAttendee(list, "sam@ACME.com")?.name).toBe("Sam");
  });

  it("is undefined for a stranger, an absent list, or no email", () => {
    expect(findAttendee(list, "jo@acme.com")).toBeUndefined();
    expect(findAttendee(undefined, "sam@acme.com")).toBeUndefined();
    expect(findAttendee(list, undefined)).toBeUndefined();
  });
});

describe("setAttendeeStatus", () => {
  const list: Attendee[] = [
    { email: "sam@acme.com", status: "pending" },
    { email: "mo@acme.com", status: "accepted" },
  ];

  it("sets one person's RSVP and leaves the rest identical", () => {
    const next = setAttendeeStatus(list, "SAM@acme.com", "declined")!;
    expect(next[0]).toEqual({ email: "sam@acme.com", status: "declined" });
    expect(next[1]).toBe(list[1]); // untouched entries keep identity
  });

  it("returns null when nothing would change", () => {
    expect(setAttendeeStatus(list, "mo@acme.com", "accepted")).toBeNull();
    expect(setAttendeeStatus(list, "jo@acme.com", "accepted")).toBeNull();
    expect(setAttendeeStatus(undefined, "sam@acme.com", "accepted")).toBeNull();
  });

  it("treats an absent status as pending", () => {
    expect(setAttendeeStatus([{ email: "a@b.co" }], "a@b.co", "pending")).toBeNull();
    expect(setAttendeeStatus([{ email: "a@b.co" }], "a@b.co", "accepted")).toEqual([
      { email: "a@b.co", status: "accepted" },
    ]);
  });

  it("does not mutate the input", () => {
    const input: Attendee[] = [{ email: "a@b.co", status: "pending" }];
    setAttendeeStatus(input, "a@b.co", "accepted");
    expect(input[0].status).toBe("pending");
  });
});

describe("setAttendeeOptional / toggleAttendeeOptional", () => {
  it("marks optional and drops the key rather than writing false", () => {
    const on = setAttendeeOptional([{ email: "a@b.co" }], "a@b.co", true)!;
    expect(on).toEqual([{ email: "a@b.co", optional: true }]);
    const off = setAttendeeOptional(on, "a@b.co", false)!;
    expect(off).toEqual([{ email: "a@b.co" }]);
    expect("optional" in off[0]).toBe(false);
  });

  it("returns null when already in that state or absent", () => {
    expect(setAttendeeOptional([{ email: "a@b.co" }], "a@b.co", false)).toBeNull();
    expect(setAttendeeOptional([{ email: "a@b.co" }], "x@b.co", true)).toBeNull();
  });

  it("toggles", () => {
    const list: Attendee[] = [{ email: "a@b.co" }];
    const on = toggleAttendeeOptional(list, "A@B.co")!;
    expect(on[0].optional).toBe(true);
    expect(toggleAttendeeOptional(on, "a@b.co")![0].optional).toBeUndefined();
    expect(toggleAttendeeOptional(list, "nobody@b.co")).toBeNull();
  });
});

describe("organizerOf / isOrganizer", () => {
  it("normalises the address", () => {
    expect(organizerOf({ organizer: "  Sam@Acme.com " })).toBe("sam@acme.com");
  });

  it("is undefined without one — never the first attendee", () => {
    expect(organizerOf({})).toBeUndefined();
    expect(organizerOf({ organizer: "   " })).toBeUndefined();
  });

  it("compares case-insensitively and is false for nobody", () => {
    const e = { organizer: "sam@acme.com" };
    expect(isOrganizer(e, "SAM@acme.com")).toBe(true);
    expect(isOrganizer(e, "mo@acme.com")).toBe(false);
    expect(isOrganizer(e, undefined)).toBe(false);
    expect(isOrganizer({}, "sam@acme.com")).toBe(false);
  });
});

describe("RSVP_CHOICES", () => {
  it("offers yes / maybe / no and never pending", () => {
    expect(RSVP_CHOICES.map((c) => c.label)).toEqual(["Yes", "Maybe", "No"]);
    expect(RSVP_CHOICES.map((c) => c.status)).not.toContain("pending");
  });
});
