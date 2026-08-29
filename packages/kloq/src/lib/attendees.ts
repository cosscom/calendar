/**
 * Attendee helpers — pure, no React, no DOM.
 *
 * The panel's attendee row is a chip list, so everything it needs to render a
 * person (initials, a stable colour, a short label) and everything it needs to
 * mutate the list (parse, dedupe, remove, cycle RSVP) lives here where it can
 * be unit-tested without mounting anything.
 */

import type { Attendee, AttendeeStatus, CalEvent } from "./calendar-types";
import { plural } from "./event-text";

/**
 * Deliberately permissive: one `@`, a dot-bearing domain, no whitespace or
 * list separators. This is UI-side sanity checking, not RFC 5322 — the point
 * is to reject "sam" and "sam@" while accepting anything a mail server would.
 */
const EMAIL_RE = /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]{2,}$/;

export function isValidEmail(value: string): boolean {
  return EMAIL_RE.test(value.trim());
}

/** Normalised identity for an address — emails are case-insensitive in practice. */
export const emailKey = (email: string) => email.trim().toLowerCase();

/**
 * Parse one typed entry into an attendee.
 *
 * Accepts a bare address (`sam@acme.com`) or a display-name form
 * (`Sam Rivera <sam@acme.com>`, quotes optional). Returns `null` when there's
 * no valid address to be found — the caller shows an invalid state.
 */
export function parseAttendee(raw: string): Attendee | null {
  const input = raw.trim();
  if (!input) return null;

  const angled = /^(.*?)<([^<>]+)>$/.exec(input);
  if (angled) {
    const email = angled[2].trim();
    if (!isValidEmail(email)) return null;
    const name = angled[1].trim().replace(/^["']|["']$/g, "").trim();
    return name ? { email, name, status: "pending" } : { email, status: "pending" };
  }

  if (!isValidEmail(input)) return null;
  return { email: input, status: "pending" };
}

/**
 * Split a pasted blob into entries. Commas and semicolons separate, but not
 * inside `<...>`, and newlines always do.
 */
export function splitAttendeeInput(raw: string): string[] {
  return raw
    .split(/[,;\n]+(?![^<]*>)/)
    .map((s) => s.trim())
    .filter(Boolean);
}

/**
 * Append one entry, deduped by lowercased email. Returns `null` when the entry
 * is unparseable or already present — nothing changed, so nothing to commit.
 */
export function addAttendee(
  list: readonly Attendee[] | undefined,
  raw: string,
): Attendee[] | null {
  const parsed = parseAttendee(raw);
  if (!parsed) return null;
  const current = list ?? [];
  if (current.some((a) => emailKey(a.email) === emailKey(parsed.email))) return null;
  return [...current, parsed];
}

/** Append every parseable, non-duplicate entry in a pasted blob. */
export function addAttendees(
  list: readonly Attendee[] | undefined,
  raw: string,
): Attendee[] | null {
  let next: Attendee[] | null = null;
  for (const entry of splitAttendeeInput(raw)) {
    const grown = addAttendee(next ?? list, entry);
    if (grown) next = grown;
  }
  return next;
}

export function removeAttendee(
  list: readonly Attendee[] | undefined,
  email: string,
): Attendee[] {
  return (list ?? []).filter((a) => emailKey(a.email) !== emailKey(email));
}

/** What to show as the person's name — display name, else the address. */
export function attendeeLabel(a: Attendee): string {
  return a.name?.trim() || a.email;
}

/**
 * Two-letter initials.
 * - name: first letters of the first two words ("Sam Rivera" → "SR")
 * - single word / email local part: split on `. _ - +` first, else first two
 *   characters ("sam.rivera@x" → "SR", "sam@x" → "SA")
 */
export function initialsFor(a: Pick<Attendee, "email" | "name">): string {
  const source = a.name?.trim() || a.email.split("@")[0] || "";
  const words = source.split(/[\s._\-+]+/).filter(Boolean);
  if (words.length === 0) return "?";
  if (words.length === 1) {
    const letters = words[0].replace(/[^\p{L}\p{N}]/gu, "");
    return (letters.slice(0, 2) || "?").toUpperCase();
  }
  return (words[0][0] + words[1][0]).toUpperCase();
}

/**
 * Stable hue for an address, so the same person is the same colour across
 * renders, sessions and events. Plain FNV-1a — deterministic, no deps.
 */
export function avatarHue(email: string): number {
  const key = emailKey(email);
  let h = 0x811c9dc5;
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h % 360;
}

export const attendeeStatus = (a: Attendee): AttendeeStatus => a.status ?? "pending";

export interface AttendeeSummary {
  total: number;
  accepted: number;
  declined: number;
  tentative: number;
  pending: number;
}

export function summarize(list: readonly Attendee[] | undefined): AttendeeSummary {
  const s: AttendeeSummary = {
    total: 0,
    accepted: 0,
    declined: 0,
    tentative: 0,
    pending: 0,
  };
  for (const a of list ?? []) {
    s.total++;
    s[attendeeStatus(a)]++;
  }
  return s;
}

/** "3 guests · 2 yes" — the one-line header above the chip list. */
export function summaryLabel(list: readonly Attendee[] | undefined): string {
  const s = summarize(list);
  if (s.total === 0) return "No guests";
  const head = plural(s.total, "guest");
  const parts: string[] = [];
  if (s.accepted) parts.push(`${s.accepted} yes`);
  if (s.declined) parts.push(`${s.declined} no`);
  if (s.tentative) parts.push(`${s.tentative} maybe`);
  return parts.length ? `${head} · ${parts.join(", ")}` : head;
}

/** Click-through order on a status dot: pending → yes → maybe → no → pending. */
const CYCLE: AttendeeStatus[] = ["pending", "accepted", "tentative", "declined"];

export function cycleStatus(status: AttendeeStatus | undefined): AttendeeStatus {
  const i = CYCLE.indexOf(status ?? "pending");
  return CYCLE[(i + 1) % CYCLE.length];
}

export const STATUS_LABEL: Record<AttendeeStatus, string> = {
  accepted: "Accepted",
  declined: "Declined",
  tentative: "Maybe",
  pending: "Awaiting reply",
};

/* ── RSVP & roles ─────────────────────────────────────────────────────
   Everything the panel needs to answer two questions: "am I on this?" and
   "whose invite is it?". Both are answered against an email the host tells
   us is the current user — the component has no notion of an account.
   ──────────────────────────────────────────────────────────────────── */

/** Find someone on the list by address, case-insensitively. */
export function findAttendee(
  list: readonly Attendee[] | undefined,
  email: string | undefined,
): Attendee | undefined {
  if (!email) return undefined;
  const key = emailKey(email);
  return (list ?? []).find((a) => emailKey(a.email) === key);
}

/**
 * Set one person's RSVP. Returns `null` when nothing would change — they're
 * not on the invite, or they already answered that — so the caller can skip
 * a store commit that would otherwise land in undo history as a no-op.
 */
export function setAttendeeStatus(
  list: readonly Attendee[] | undefined,
  email: string,
  status: AttendeeStatus,
): Attendee[] | null {
  const key = emailKey(email);
  let changed = false;
  const next = (list ?? []).map((a) => {
    if (emailKey(a.email) !== key || attendeeStatus(a) === status) return a;
    changed = true;
    return { ...a, status };
  });
  return changed ? next : null;
}

/**
 * Flip one person between required and optional (RFC 5545
 * `ROLE=OPT-PARTICIPANT`). `null` when they're not on the invite.
 *
 * `optional: false` is written as an absent key, not as `false` — required is
 * the default, and a payload full of `optional: false` is noise in the
 * persisted JSON and in every diff of it.
 */
export function setAttendeeOptional(
  list: readonly Attendee[] | undefined,
  email: string,
  optional: boolean,
): Attendee[] | null {
  const key = emailKey(email);
  let changed = false;
  const next = (list ?? []).map((a) => {
    if (emailKey(a.email) !== key || Boolean(a.optional) === optional) return a;
    changed = true;
    if (optional) return { ...a, optional: true };
    const { optional: _drop, ...rest } = a;
    return rest;
  });
  return changed ? next : null;
}

/** Toggle helper for the panel's optional control. */
export function toggleAttendeeOptional(
  list: readonly Attendee[] | undefined,
  email: string,
): Attendee[] | null {
  const current = findAttendee(list, email);
  if (!current) return null;
  return setAttendeeOptional(list, email, !current.optional);
}

/**
 * Whose invite this is, normalised — or `undefined` for an event that names
 * no organiser. Deliberately NOT "the first attendee": see the doc on
 * `CalEvent.organizer` for why a positional reading of a deduped, removable
 * list is the wrong place to keep a role.
 */
export function organizerOf(
  event: Pick<CalEvent, "organizer">,
): string | undefined {
  const email = event.organizer?.trim();
  return email ? emailKey(email) : undefined;
}

/** Is this address the organiser of that event? */
export function isOrganizer(
  event: Pick<CalEvent, "organizer">,
  email: string | undefined,
): boolean {
  if (!email) return false;
  return organizerOf(event) === emailKey(email);
}

/**
 * The RSVP control's three answers, in the order Notion (and everyone else)
 * shows them. `pending` isn't offered: "no answer" is a state you leave, not
 * one you choose.
 */
export const RSVP_CHOICES: readonly {
  status: Extract<AttendeeStatus, "accepted" | "tentative" | "declined">;
  label: string;
}[] = [
  { status: "accepted", label: "Yes" },
  { status: "tentative", label: "Maybe" },
  { status: "declined", label: "No" },
];

/**
 * A meeting URL is worth surfacing as a Join button only when it's an
 * absolute http(s) link — otherwise it's just text the user is mid-typing.
 */
export function isJoinableUrl(url: string | undefined): boolean {
  if (!url) return false;
  try {
    const u = new URL(url.trim());
    return u.protocol === "http:" || u.protocol === "https:";
  } catch {
    return false;
  }
}

/** "meet.google.com/abc-defg" — hostname + path, no scheme, for compact display. */
export function shortUrl(url: string): string {
  try {
    const u = new URL(url.trim());
    const path = u.pathname === "/" ? "" : u.pathname;
    return `${u.host}${path}`.replace(/\/$/, "");
  } catch {
    return url.trim();
  }
}
