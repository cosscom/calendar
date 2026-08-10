/**
 * Public surface of the Scheduling context.
 *
 * `import { scheduling } from "@/server/scheduling"` is the ONLY entry point
 * the app layer may use — never `./application/*`, never `./infra/*`, never
 * `@/db/client`. Routes and server actions get use cases already bound to the
 * Drizzle repositories, and domain types + errors to narrow on.
 *
 * Every use case takes the caller's `UserId` as its first argument and
 * enforces ownership itself. There is no ambient "current user" here: the
 * interface layer resolves the session (`@/server/identity`) and passes the id
 * in, which is what keeps "who is asking?" impossible to forget.
 */

// This module reaches the database; importing it from a client component is a
// bug, and this makes it a build error rather than a runtime surprise.
import "server-only";

import { newId, type CalendarId, type EventId, type UserId } from "@/server/shared";

import {
  type CreateCalendarInput,
  type CreateEventInput,
  type ListEventsInput,
  type SchedulingPorts,
  createCalendar,
  createEvent,
  deleteEvent,
  ensureUserProvisioned,
  getEvent,
  getPreferences,
  listCalendars,
  listEventsInRange,
  markOnboarded,
  renameCalendar,
  setDefaultCalendar,
  setKeymap,
  setTimeZones,
  setViewPreferences,
  updateEvent,
} from "./application";
import { type EventPatch, type ViewPreferencesPatch } from "./domain";
import { drizzleSchedulingPorts } from "./infra/repositories";

/* ── domain vocabulary the app layer needs to render and narrow ── */

export type {
  AllDayEvent,
  Calendar,
  CalendarColor,
  CalendarKind,
  DomainError,
  Event,
  EventAttendee,
  EventExtras,
  EventOrigin,
  EventPatch,
  EventReminder,
  EventWhen,
  LocalOrigin,
  SyncedOrigin,
  TimedEvent,
  UserPreferences,
  ViewPreferencesPatch,
  WeekStartDay,
} from "./domain";

export {
  isWeekStartDay,
  CALENDAR_COLORS,
  DEFAULT_CALENDAR_COLOR,
  DEFAULT_CALENDAR_NAME,
  isAllDay,
  isCalendarColor,
  isLocalOrigin,
  isSyncedOrigin,
  isTimed,
  overlapsRange,
} from "./domain";

export type {
  CalendarRepository,
  CreateCalendarInput,
  CreateEventInput,
  EventRepository,
  ListEventsInput,
  ListEventsOptions,
  PreferencesRepository,
  ProvisionedUser,
  SchedulingPorts,
} from "./application";

/**
 * Build a service bound to a given set of ports. The app uses the default
 * export below; this exists so a future transactional caller (or an
 * integration test) can bind the same use cases to a different `Db`.
 */
export function makeSchedulingService(ports: SchedulingPorts) {
  return {
    /* events */
    createEvent: (callerId: UserId, input: CreateEventInput) =>
      createEvent(ports, callerId, input),
    updateEvent: (callerId: UserId, eventId: EventId, patch: EventPatch) =>
      updateEvent(ports, callerId, eventId, patch),
    deleteEvent: (callerId: UserId, eventId: EventId) =>
      deleteEvent(ports, callerId, eventId),
    getEvent: (callerId: UserId, eventId: EventId) =>
      getEvent(ports, callerId, eventId),
    listEventsInRange: (callerId: UserId, input: ListEventsInput) =>
      listEventsInRange(ports, callerId, input),

    /* calendars */
    createCalendar: (callerId: UserId, input: CreateCalendarInput) =>
      createCalendar(ports, callerId, input),
    renameCalendar: (callerId: UserId, calendarId: CalendarId, name: string) =>
      renameCalendar(ports, callerId, calendarId, name),
    listCalendars: (callerId: UserId) => listCalendars(ports, callerId),

    /* preferences + provisioning */
    getPreferences: (callerId: UserId) => getPreferences(ports, callerId),
    setDefaultCalendar: (callerId: UserId, calendarId: CalendarId) =>
      setDefaultCalendar(ports, callerId, calendarId),
    setTimeZones: (
      callerId: UserId,
      displayTimeZone: string | null,
      secondaryTimeZones: readonly string[],
    ) => setTimeZones(ports, callerId, displayTimeZone, secondaryTimeZones),
    setViewPreferences: (callerId: UserId, patch: ViewPreferencesPatch) =>
      setViewPreferences(ports, callerId, patch),
    setKeymap: (
      callerId: UserId,
      keymap: Readonly<Record<string, string | null>>,
    ) => setKeymap(ports, callerId, keymap),
    markOnboarded: (callerId: UserId) => markOnboarded(ports, callerId),
    ensureUserProvisioned: (callerId: UserId) =>
      ensureUserProvisioned(ports, callerId),

    /** The ports themselves, for code that needs to compose a use case. */
    ports,
  };
}

export type SchedulingService = ReturnType<typeof makeSchedulingService>;

/** The app's scheduling service, on the shared pool. */
export const scheduling: SchedulingService = makeSchedulingService({
  ...drizzleSchedulingPorts(),
  newId,
});
