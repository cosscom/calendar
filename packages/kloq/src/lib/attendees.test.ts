import { describe, expect, it } from "vitest";
import {
  addAttendee,
  addAttendees,
  attendeeLabel,
  avatarHue,
  cycleStatus,
  emailKey,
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
