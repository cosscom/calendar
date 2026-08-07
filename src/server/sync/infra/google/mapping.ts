/**
 * Google Calendar payloads → our shapes. The anti-corruption layer: nothing
 * Google-shaped escapes this directory.
 */

import type {
  ExternalCalendar,
  ExternalChange,
  ExternalEvent,
} from "../../domain";

export interface GoogleCalendarListEntry {
  id: string;
  summary?: string;
  summaryOverride?: string;
  primary?: boolean;
  accessRole?: string;
  deleted?: boolean;
}

export interface GoogleEvent {
  id: string;
  etag?: string;
  status?: string;
  summary?: string;
  description?: string;
  location?: string;
  updated?: string;
  start?: { date?: string; dateTime?: string };
  end?: { date?: string; dateTime?: string };
  eventType?: string;
}

/** Our push payload as a Google event body. */
export function toGoogleEventBody(payload: {
  title: string;
  description: string | null;
  location?: string | null;
  when:
    | { allDay: true; start: string; end: string }
    | { allDay: false; start: string; end: string };
}): Record<string, unknown> {
  return {
    summary: payload.title,
    description: payload.description ?? "",
    location: payload.location ?? "",
    start: payload.when.allDay
      ? { date: payload.when.start, dateTime: null }
      : { dateTime: payload.when.start, date: null },
    end: payload.when.allDay
      ? { date: payload.when.end, dateTime: null }
      : { dateTime: payload.when.end, date: null },
  };
}

export function toExternalCalendar(
  entry: GoogleCalendarListEntry,
): ExternalCalendar | null {
  if (entry.deleted) return null;
  return {
    externalId: entry.id,
    name: entry.summaryOverride ?? entry.summary ?? entry.id,
    isPrimary: entry.primary ?? false,
    canWrite: entry.accessRole === "owner" || entry.accessRole === "writer",
  };
}

/** Null for payloads that are neither a usable event nor a delete (e.g. no times). */
export function toExternalChange(event: GoogleEvent): ExternalChange | null {
  if (event.status === "cancelled") {
    return { kind: "delete", externalId: event.id };
  }

  const start = event.start;
  const end = event.end;
  if (!start || !end) return null;

  let when: ExternalEvent["when"];
  if (start.date && end.date) {
    // Google's date-only end is already exclusive — same convention as ours.
    when = { allDay: true, start: start.date, end: end.date };
  } else if (start.dateTime && end.dateTime) {
    when = { allDay: false, start: start.dateTime, end: end.dateTime };
  } else {
    return null;
  }

  return {
    kind: "upsert",
    event: {
      externalId: event.id,
      etag: event.etag ?? null,
      title: event.summary ?? "(No title)",
      description: event.description ?? null,
      location: event.location ?? null,
      when,
      updatedAt: event.updated ?? null,
    },
  };
}
