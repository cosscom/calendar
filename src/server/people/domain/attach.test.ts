import { describe, expect, it } from "vitest";

import {
  type AttachCandidate,
  pickAttachTarget,
  scoreNoteAgainstEvent,
  titleTokens,
} from "./attach";

const ada = { email: "ada@example.com", name: "Ada Lovelace" };
const bob = { email: "bob@example.com", name: "Bob" };

const candidate = (
  eventId: string,
  title: string,
  participants: AttachCandidate["participants"] = [],
): AttachCandidate => ({ eventId, title, participants });

describe("titleTokens", () => {
  it("lowercases, splits, drops short tokens and stopwords", () => {
    expect(titleTokens("The Q3 Launch-Plan meeting")).toEqual(
      new Set(["launch", "plan"]),
    );
  });
});

describe("scoreNoteAgainstEvent", () => {
  it("scores an attendee display-name mention in the body", () => {
    const score = scoreNoteAgainstEvent(
      { title: "Notes", body: "Ada Lovelace agreed to ship." },
      candidate("e1", "1:1", [ada]),
    );
    expect(score).toBe(2);
  });

  it("scores an attendee email mention", () => {
    const score = scoreNoteAgainstEvent(
      { title: "Notes", body: "follow up with bob@example.com" },
      candidate("e1", "1:1", [bob]),
    );
    expect(score).toBe(2);
  });

  it("does not double-count name AND email for one attendee", () => {
    const score = scoreNoteAgainstEvent(
      { title: "Notes", body: "Ada Lovelace <ada@example.com>" },
      candidate("e1", "1:1", [ada]),
    );
    expect(score).toBe(2);
  });

  it("scores title token overlap one point per shared token", () => {
    const score = scoreNoteAgainstEvent(
      { title: "Roadmap review notes", body: "" },
      candidate("e1", "Q3 roadmap review"),
    );
    expect(score).toBe(2);
  });

  it("ignores names shorter than three characters", () => {
    const score = scoreNoteAgainstEvent(
      { title: "Notes", body: "we did stuff" },
      // "we" appears in the body but is too short to mean anything
      candidate("e1", "1:1", [{ email: "w@example.com", name: "we" }]),
    );
    expect(score).toBe(0);
  });

  it("matches case-insensitively", () => {
    const score = scoreNoteAgainstEvent(
      { title: "notes", body: "ADA LOVELACE was there" },
      candidate("e1", "1:1", [ada]),
    );
    expect(score).toBe(2);
  });
});

describe("pickAttachTarget", () => {
  const note = { title: "Roadmap sync", body: "Ada Lovelace will own the doc." };

  it("returns null with no candidates", () => {
    expect(pickAttachTarget(note, [])).toBeNull();
  });

  it("attaches to the unique high scorer", () => {
    const target = pickAttachTarget(note, [
      candidate("e1", "Roadmap sync", [ada]),
      candidate("e2", "Focus block"),
    ]);
    expect(target).toBe("e1");
  });

  it("goes to the review tray on a tie", () => {
    const target = pickAttachTarget(note, [
      candidate("e1", "1:1", [ada]),
      candidate("e2", "Planning", [ada]),
    ]);
    expect(target).toBeNull();
  });

  it("goes to the review tray when the best score is below the threshold", () => {
    const target = pickAttachTarget(
      { title: "Roadmap", body: "" },
      [candidate("e1", "Roadmap planning"), candidate("e2", "Focus block")],
    );
    expect(target).toBeNull();
  });

  it("attaches when one candidate clearly outranks another scoring one", () => {
    const target = pickAttachTarget(note, [
      candidate("e1", "Roadmap sync", [ada]),
      candidate("e2", "Roadmap sync"),
    ]);
    expect(target).toBe("e1");
  });

  it("scores zero-participant candidates without attaching on noise", () => {
    const target = pickAttachTarget(
      { title: "random musings", body: "nothing relevant" },
      [candidate("e1", "Standup", [ada, bob]), candidate("e2", "Lunch")],
    );
    expect(target).toBeNull();
  });
});
