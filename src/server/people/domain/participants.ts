/**
 * Participants — who an event was with, derived from the scheduling event's
 * extras bag. Pure: no I/O, no imports outside domain layers and the shared
 * kernel.
 */

import { type EventExtras } from "@/server/scheduling/domain";

export type ParticipantRole = "attendee" | "organizer";

export interface Participant {
  readonly email: string;
  readonly name?: string;
  readonly role: ParticipantRole;
}

const EMAIL = /^[^\s@]+@[^\s@]+$/;

/**
 * Trim + lowercase, unwrapping `mailto:` and `Name <email>` forms. Null when
 * the result is not a plausible address — a person row keyed on garbage is
 * worse than no row.
 */
export function normalizeEmail(raw: string): string | null {
  let value = raw.trim();
  const bracketed = /<([^<>]+)>/.exec(value);
  if (bracketed) value = bracketed[1].trim();
  value = value.replace(/^mailto:/i, "").trim().toLowerCase();
  return EMAIL.test(value) ? value : null;
}

/** The display name in a `Name <email>` string, if there is one. */
function nameBefore(raw: string): string | undefined {
  const match = /^([^<>]+)</.exec(raw.trim());
  const name = match?.[1].trim().replace(/^"|"$/g, "").trim();
  return name ? name : undefined;
}

/**
 * Organizer + attendees, deduped by normalized email. The organizer role wins
 * a collision, and the fullest name seen wins the `name` slot.
 */
export function extractParticipants(
  extras: EventExtras | undefined,
): Participant[] {
  const byEmail = new Map<string, { name?: string; role: ParticipantRole }>();

  const add = (
    email: string | null,
    name: string | undefined,
    role: ParticipantRole,
  ) => {
    if (!email) return;
    const existing = byEmail.get(email);
    byEmail.set(email, {
      name: bestName(existing?.name, name),
      role: existing?.role === "organizer" ? "organizer" : role,
    });
  };

  for (const attendee of extras?.attendees ?? []) {
    add(normalizeEmail(attendee.email), attendee.name?.trim() || undefined, "attendee");
  }
  if (extras?.organizer) {
    add(normalizeEmail(extras.organizer), nameBefore(extras.organizer), "organizer");
  }

  return [...byEmail.entries()].map(([email, p]) => ({
    email,
    ...(p.name ? { name: p.name } : {}),
    role: p.role,
  }));
}

/** The fuller of two candidate display names. */
export function bestName(
  a: string | null | undefined,
  b: string | null | undefined,
): string | undefined {
  if (!a) return b ?? undefined;
  if (!b) return a;
  return b.length > a.length ? b : a;
}

/** Drop participants whose email is in `excluded` (compared normalized). */
export function withoutEmails(
  participants: readonly Participant[],
  excluded: Iterable<string>,
): Participant[] {
  const drop = new Set<string>();
  for (const email of excluded) {
    const normalized = normalizeEmail(email);
    if (normalized) drop.add(normalized);
  }
  return participants.filter((p) => !drop.has(p.email));
}
