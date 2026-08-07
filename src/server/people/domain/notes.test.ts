import { describe, expect, it } from "vitest";

import { contentHash, parseNoteFile } from "./notes";

describe("parseNoteFile", () => {
  it("takes date and title from front matter first", () => {
    const note = parseNoteFile(
      "export.md",
      "---\ntitle: Quarterly review\ndate: 2026-08-05T14:00:00Z\n---\n# Some heading\nBody.",
    );
    expect(note.title).toBe("Quarterly review");
    expect(note.noteAt?.toISOString()).toBe("2026-08-05T14:00:00.000Z");
    expect(note.body).toBe("# Some heading\nBody.");
  });

  it("reads quoted front-matter values and date-only dates", () => {
    const note = parseNoteFile(
      "x.md",
      '---\ntitle: "Kickoff"\ndate: 2026-08-05\n---\nBody',
    );
    expect(note.title).toBe("Kickoff");
    expect(note.noteAt?.toISOString()).toBe("2026-08-05T00:00:00.000Z");
  });

  it("falls back to the first heading for the title and its date", () => {
    const note = parseNoteFile(
      "export.md",
      "# Sync with Ada — 2026-08-05 14:30\n\nDiscussed the launch.",
    );
    expect(note.title).toBe("Sync with Ada");
    expect(note.noteAt?.toISOString()).toBe("2026-08-05T14:30:00.000Z");
  });

  it("falls back to a filename date when the content has none", () => {
    const note = parseNoteFile("2026-08-05 Standup.md", "Just prose, no heading.");
    expect(note.noteAt?.toISOString()).toBe("2026-08-05T00:00:00.000Z");
    expect(note.title).toBe("Standup");
  });

  it("uses the filename stem as the title of last resort", () => {
    const note = parseNoteFile("board-notes.txt", "prose");
    expect(note.title).toBe("board-notes");
    expect(note.noteAt).toBeNull();
  });

  it("titles an entirely dateless, titleless note", () => {
    const note = parseNoteFile("2026-08-05.md", "prose");
    expect(note.title).toBe("Untitled note");
  });

  it("honours an offset in a front-matter datetime", () => {
    const note = parseNoteFile(
      "x.md",
      "---\ndate: 2026-08-05T14:00:00+02:00\n---\nBody",
    );
    expect(note.noteAt?.toISOString()).toBe("2026-08-05T12:00:00.000Z");
  });

  it("prefers a deeper heading when it is the first one", () => {
    const note = parseNoteFile("x.md", "intro line\n\n## Retro 2026-08-05\ntext");
    expect(note.title).toBe("Retro");
  });
});

describe("contentHash / externalRef", () => {
  it("is stable for identical content", () => {
    expect(contentHash("same content")).toBe(contentHash("same content"));
    expect(parseNoteFile("a.md", "body").externalRef).toBe(
      parseNoteFile("b.md", "body").externalRef,
    );
  });

  it("differs when content differs", () => {
    expect(contentHash("one")).not.toBe(contentHash("two"));
  });
});
