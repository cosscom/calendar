import { describe, expect, it } from "vitest";

import {
  bestName,
  extractParticipants,
  normalizeEmail,
  withoutEmails,
} from "./participants";

describe("normalizeEmail", () => {
  it("trims and lowercases", () => {
    expect(normalizeEmail("  Ada@Example.COM ")).toBe("ada@example.com");
  });

  it("unwraps Name <email> forms", () => {
    expect(normalizeEmail("Ada Lovelace <ada@example.com>")).toBe(
      "ada@example.com",
    );
  });

  it("unwraps mailto:", () => {
    expect(normalizeEmail("mailto:ada@example.com")).toBe("ada@example.com");
  });

  it("rejects non-addresses", () => {
    expect(normalizeEmail("")).toBeNull();
    expect(normalizeEmail("   ")).toBeNull();
    expect(normalizeEmail("not an email")).toBeNull();
    expect(normalizeEmail("no-at-sign.example.com")).toBeNull();
    expect(normalizeEmail("two@at@signs weird")).toBeNull();
  });

  it("keeps plus addressing and dots", () => {
    expect(normalizeEmail("a.b+cal@example.co.uk")).toBe("a.b+cal@example.co.uk");
  });
});

describe("extractParticipants", () => {
  it("returns nothing for absent or empty extras", () => {
    expect(extractParticipants(undefined)).toEqual([]);
    expect(extractParticipants({})).toEqual([]);
    expect(extractParticipants({ location: "HQ" })).toEqual([]);
  });

  it("extracts attendees with normalized emails", () => {
    const result = extractParticipants({
      attendees: [
        { email: "Ada@Example.com", name: "Ada" },
        { email: "bob@example.com" },
      ],
    });
    expect(result).toEqual([
      { email: "ada@example.com", name: "Ada", role: "attendee" },
      { email: "bob@example.com", role: "attendee" },
    ]);
  });

  it("extracts the organizer with role organizer", () => {
    const result = extractParticipants({ organizer: "boss@example.com" });
    expect(result).toEqual([
      { email: "boss@example.com", role: "organizer" },
    ]);
  });

  it("parses the organizer's Name <email> form", () => {
    const result = extractParticipants({
      organizer: "Grace Hopper <grace@example.com>",
    });
    expect(result).toEqual([
      { email: "grace@example.com", name: "Grace Hopper", role: "organizer" },
    ]);
  });

  it("dedupes an organizer who is also an attendee — organizer role wins", () => {
    const result = extractParticipants({
      organizer: "ada@example.com",
      attendees: [{ email: "Ada@example.com", name: "Ada Lovelace" }],
    });
    expect(result).toEqual([
      { email: "ada@example.com", name: "Ada Lovelace", role: "organizer" },
    ]);
  });

  it("drops attendees with unusable emails", () => {
    const result = extractParticipants({
      attendees: [{ email: "" }, { email: "nope" }, { email: "ok@example.com" }],
    });
    expect(result.map((p) => p.email)).toEqual(["ok@example.com"]);
  });

  it("keeps the fuller name across duplicates", () => {
    const result = extractParticipants({
      attendees: [
        { email: "ada@example.com", name: "Ada" },
        { email: "ADA@example.com", name: "Ada Lovelace" },
      ],
    });
    expect(result).toEqual([
      { email: "ada@example.com", name: "Ada Lovelace", role: "attendee" },
    ]);
  });
});

describe("withoutEmails", () => {
  const participants = extractParticipants({
    attendees: [
      { email: "me@example.com" },
      { email: "them@example.com", name: "Them" },
    ],
  });

  it("filters self addresses, compared normalized", () => {
    expect(withoutEmails(participants, ["  Me@Example.COM "])).toEqual([
      { email: "them@example.com", name: "Them", role: "attendee" },
    ]);
  });

  it("leaves everyone when nothing is excluded", () => {
    expect(withoutEmails(participants, [])).toHaveLength(2);
  });

  it("ignores unparseable exclusions", () => {
    expect(withoutEmails(participants, ["", "garbage"])).toHaveLength(2);
  });
});

describe("bestName", () => {
  it("prefers whichever is present, then the fuller one", () => {
    expect(bestName(null, "Ada")).toBe("Ada");
    expect(bestName("Ada", undefined)).toBe("Ada");
    expect(bestName("Ada", "Ada Lovelace")).toBe("Ada Lovelace");
    expect(bestName("Ada Lovelace", "Ada")).toBe("Ada Lovelace");
    expect(bestName(null, undefined)).toBeUndefined();
  });
});
