/**
 * The wire contract for mutator args: a row of the `event` table, validated
 * on both ends. zod's inferred types are the row types the rest of the demo
 * uses — Zero's own `Row<>` leaves `json()` columns untyped.
 */
import { z } from "zod";

const attendee = z.object({
  email: z.string(),
  name: z.string().optional(),
  status: z.enum(["accepted", "declined", "tentative", "pending"]).optional(),
  optional: z.boolean().optional(),
});
const reminder = z.object({
  minutesBefore: z.number(),
  method: z.enum(["popup", "email"]).optional(),
});
const nullable = <T extends z.ZodType>(s: T) => s.nullable();

export const eventRowSchema = z.object({
  id: z.string(),
  title: z.string(),
  description: nullable(z.string()),
  color: nullable(z.string()),
  location: nullable(z.string()),
  meetingUrl: nullable(z.string()),
  attendees: nullable(z.array(attendee)),
  organizer: nullable(z.string()),
  reminders: nullable(z.array(reminder)),
  busy: nullable(z.boolean()),
  readOnly: nullable(z.boolean()),
  calendarId: nullable(z.string()),
  rrule: nullable(z.string()),
  exdates: nullable(z.array(z.string())),
  recurrenceId: nullable(z.string()),
  timeZone: nullable(z.string()),
  allDay: z.boolean(),
  start: z.string(),
  end: z.string(),
  startMs: z.number(),
  endMs: z.number(),
});
export type EventRowInput = z.infer<typeof eventRowSchema>;

export const eventRowPatchSchema = eventRowSchema.partial().required({ id: true });
export type EventRowPatch = z.infer<typeof eventRowPatchSchema>;

export const opSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("add"), row: eventRowSchema }),
  z.object({ type: z.literal("update"), row: eventRowPatchSchema }),
  z.object({ type: z.literal("remove"), id: z.string() }),
]);
export type EventOp = z.infer<typeof opSchema>;
