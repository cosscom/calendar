/**
 * Markdown note parsing — Granola's export is the target shape. `noteAt`
 * resolution order: front-matter `date:` → a date in the first heading → a
 * date in the filename; null when none is found (the import falls back to
 * "now" and the note lands in the review tray).
 */

export interface ParsedNote {
  readonly title: string;
  /** The content with any front-matter block stripped. */
  readonly body: string;
  readonly noteAt: Date | null;
  /** Content hash — re-importing the same file is a no-op. */
  readonly externalRef: string;
}

const DATE_IN_TEXT =
  /(\d{4}-\d{2}-\d{2})(?:[T ](\d{2}:\d{2})(?::\d{2})?\s*(Z|[+-]\d{2}:?\d{2})?)?/;

function parseFoundDate(text: string): Date | null {
  const match = DATE_IN_TEXT.exec(text);
  if (!match) return null;
  const [, date, time, offset] = match;
  const iso = time
    ? `${date}T${time}:00${offset ? offset.replace(/^([+-]\d{2})(\d{2})$/, "$1:$2") : "Z"}`
    : `${date}T00:00:00Z`;
  const parsed = new Date(iso);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

interface FrontMatter {
  readonly fields: ReadonlyMap<string, string>;
  readonly body: string;
}

function splitFrontMatter(content: string): FrontMatter {
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(content);
  if (!match) return { fields: new Map(), body: content };

  const fields = new Map<string, string>();
  for (const line of match[1].split(/\r?\n/)) {
    const pair = /^([A-Za-z_][\w-]*)\s*:\s*(.*)$/.exec(line);
    if (pair) fields.set(pair[1].toLowerCase(), pair[2].trim().replace(/^["']|["']$/g, ""));
  }
  return { fields, body: content.slice(match[0].length) };
}

function firstHeading(body: string): string | null {
  const match = /^#{1,6}\s+(.+)$/m.exec(body);
  return match ? match[1].trim() : null;
}

/** The text with any embedded date and dangling separators removed. */
function stripDate(text: string): string {
  return text
    .replace(DATE_IN_TEXT, "")
    .replace(/^[\s\-–—:,·|]+|[\s\-–—:,·|(]+$/g, "")
    .replace(/\(\s*\)/g, "")
    .trim();
}

/** Two seeded FNV-1a 32-bit passes over the content — deterministic, dependency-free. */
export function contentHash(content: string): string {
  const fnv1a = (seed: number): string => {
    let hash = seed >>> 0;
    for (let i = 0; i < content.length; i++) {
      hash ^= content.charCodeAt(i);
      hash = Math.imul(hash, 0x01000193) >>> 0;
    }
    return hash.toString(16).padStart(8, "0");
  };
  return `${fnv1a(0x811c9dc5)}${fnv1a(0x1b873593)}-${content.length}`;
}

export function parseNoteFile(filename: string, content: string): ParsedNote {
  const { fields, body } = splitFrontMatter(content);
  const heading = firstHeading(body);
  const stem = filename.replace(/\.[^.]+$/, "");

  const noteAt =
    (fields.get("date") ? parseFoundDate(fields.get("date")!) : null) ??
    (heading ? parseFoundDate(heading) : null) ??
    parseFoundDate(stem);

  const title =
    fields.get("title") ||
    (heading ? stripDate(heading) : "") ||
    stripDate(stem) ||
    "Untitled note";

  return { title, body, noteAt, externalRef: contentHash(content) };
}
