/**
 * Calendar use cases.
 *
 * Every one takes the caller's `UserId` and enforces ownership before it
 * touches anything. There is no "admin" path and no unscoped read: a caller
 * can only ever see their own calendars.
 */

import {
  type CalendarId,
  type Result,
  type UserId,
  asCalendarId,
  err,
  ok,
} from "@/server/shared";

import {
  type Calendar,
  type CalendarColor,
  type DomainError,
  assertOwnsCalendar,
  calendarNotFound,
  makeCalendar,
  renameCalendar as renameCalendarEntity,
} from "../domain";
import { type SchedulingPorts } from "./ports";

export interface CreateCalendarInput {
  readonly name: string;
  readonly color?: CalendarColor;
}

export async function createCalendar(
  ports: SchedulingPorts,
  callerId: UserId,
  input: CreateCalendarInput,
): Promise<Result<Calendar, DomainError>> {
  const calendar = makeCalendar({
    id: asCalendarId(ports.newId()),
    ownerId: callerId,
    name: input.name,
    color: input.color,
  });
  if (!calendar.ok) return calendar;

  await ports.calendars.save(calendar.value);
  return ok(calendar.value);
}

export async function renameCalendar(
  ports: SchedulingPorts,
  callerId: UserId,
  calendarId: CalendarId,
  name: string,
): Promise<Result<Calendar, DomainError>> {
  const owned = await loadOwnedCalendar(ports, callerId, calendarId);
  if (!owned.ok) return owned;

  const renamed = renameCalendarEntity(owned.value, name);
  if (!renamed.ok) return renamed;

  await ports.calendars.save(renamed.value);
  return ok(renamed.value);
}

export async function listCalendars(
  ports: SchedulingPorts,
  callerId: UserId,
): Promise<Result<Calendar[], DomainError>> {
  return ok(await ports.calendars.listByOwner(callerId));
}

/**
 * Load a calendar, or fail with the right error: `CalendarNotFound` when it
 * doesn't exist, `CalendarNotOwned` when it belongs to someone else. Shared by
 * every use case that names a calendar, including the event ones.
 */
export async function loadOwnedCalendar(
  ports: SchedulingPorts,
  callerId: UserId,
  calendarId: CalendarId,
): Promise<Result<Calendar, DomainError>> {
  const calendar = await ports.calendars.findById(calendarId);
  if (!calendar) return err(calendarNotFound(calendarId));
  return assertOwnsCalendar(calendar, callerId);
}
