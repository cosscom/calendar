/**
 * First-run provisioning.
 *
 * A user who has just signed up owns nothing: no calendar to create events in
 * and no preferences row to point at one. `ensureUserProvisioned` fixes that,
 * idempotently, so the wiring layer can call it on every app load without
 * caring whether it is the first.
 */

import {
  type Result,
  type UserId,
  asCalendarId,
  ok,
} from "@/server/shared";

import {
  DEFAULT_CALENDAR_COLOR,
  DEFAULT_CALENDAR_NAME,
  type Calendar,
  type DomainError,
  type UserPreferences,
  emptyPreferences,
  makeCalendar,
  withDefaultCalendar,
} from "../domain";
import { type SchedulingPorts } from "./ports";

export interface ProvisionedUser {
  readonly calendar: Calendar;
  readonly preferences: UserPreferences;
}

/**
 * Idempotent: creates the user's native calendar and a preferences row
 * pointing at it, and does nothing on a second call.
 *
 * "Nothing" is the important word. It re-reads rather than upserting blindly,
 * so a user who has since renamed their calendar, recoloured it, or chosen a
 * different default does not get it reset on their next page load. The one
 * repair it does make is re-pointing a `defaultCalendarId` that is null or
 * dangling — a user with no usable default cannot create an event at all.
 *
 * ## Concurrency
 *
 * Two of these can run at once — a double-clicked sign-up, two tabs opened
 * together — and both will read "no calendar". Deciding that in this layer is
 * therefore impossible: whatever it reads can be stale by the time it writes.
 * So the decision belongs to the write. `insertPrimaryIfAbsent` is a single
 * conditional insert backed by a unique index, and it hands back the winner,
 * so both racers end up with the same calendar and the user ends up with one.
 *
 * The preferences write below needs no such care: it is an upsert keyed by
 * user, and after the paragraph above both racers are writing the same
 * `defaultCalendarId`.
 */
export async function ensureUserProvisioned(
  ports: SchedulingPorts,
  callerId: UserId,
): Promise<Result<ProvisionedUser, DomainError>> {
  let calendar = await ports.calendars.findPrimaryByOwner(callerId);

  if (!calendar) {
    const created = makeCalendar({
      id: asCalendarId(ports.newId()),
      ownerId: callerId,
      name: DEFAULT_CALENDAR_NAME,
      color: DEFAULT_CALENDAR_COLOR,
      isPrimary: true,
    });
    if (!created.ok) return created;
    // Not `save`: an unconditional upsert here is the race. This returns the
    // calendar that actually exists, which is ours only if we won.
    calendar = await ports.calendars.insertPrimaryIfAbsent(created.value);
  }

  const stored = await ports.preferences.find(callerId);

  const defaultIsUsable =
    stored?.defaultCalendarId != null &&
    (await ports.calendars
      .findById(stored.defaultCalendarId)
      .then((c) => c?.ownerId === callerId));

  if (stored && defaultIsUsable) {
    return ok({ calendar, preferences: stored });
  }

  const preferences = withDefaultCalendar(
    stored ?? emptyPreferences(callerId),
    calendar.id,
  );
  await ports.preferences.save(preferences);
  return ok({ calendar, preferences });
}
