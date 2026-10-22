/**
 * Zero schema for the sync demo — one table, one row per `CalEvent`.
 *
 * Column names are the kloq field names; `.from()` maps them onto the
 * snake_case Postgres columns in `schema.sql`. Optional kloq fields are
 * nullable columns; `start`/`end` stay as the ISO instants kloq already
 * speaks, with `startMs`/`endMs` derived on write for ordering and ranges.
 */
import {
  boolean,
  createBuilder,
  createSchema,
  json,
  number,
  string,
  table,
  type Row,
} from "@rocicorp/zero";

const event = table("event")
  .columns({
    id: string(),
    title: string(),
    description: string().optional(),
    color: string().optional(),
    location: string().optional(),
    meetingUrl: string().from("meeting_url").optional(),
    attendees: json().optional(),
    organizer: string().optional(),
    reminders: json().optional(),
    busy: boolean().optional(),
    readOnly: boolean().from("read_only").optional(),
    calendarId: string().from("calendar_id").optional(),
    rrule: string().optional(),
    exdates: json().optional(),
    recurrenceId: string().from("recurrence_id").optional(),
    timeZone: string().from("time_zone").optional(),
    allDay: boolean().from("all_day"),
    start: string().from("start_at"),
    end: string().from("end_at"),
    startMs: number().from("start_ms"),
    endMs: number().from("end_ms"),
  })
  .primaryKey("id");

export const schema = createSchema({ tables: [event] });
export type Schema = typeof schema;

/** A synced row, as Zero hands it to queries. */
export type EventRow = Row<typeof schema.tables.event>;

export const zql = createBuilder(schema);

declare module "@rocicorp/zero" {
  interface DefaultTypes {
    schema: Schema;
  }
}
