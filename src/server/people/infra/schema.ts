/**
 * Tables owned by the people context. See PLAN.pro.md — "Feature 2". Fully
 * relational — attendee snapshots are columns, note bodies are `text`, no
 * jsonb. `event_id` columns are references by id, never FKs across contexts.
 */

import {
  boolean,
  index,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";

// FK target only — no query in this context joins `user`. Relative, like the
// other contexts' schemas: Drizzle Kit resolves no `@/` alias.
import { user } from "../../identity/infra/schema";
import { appInstalls } from "../../apps/infra/schema";

export const people = pgTable(
  "people",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    /** Normalized: trim + lowercase. */
    email: text("email").notNull(),
    /** Best name seen so far. */
    displayName: text("display_name"),
    firstSeenAt: timestamp("first_seen_at", { withTimezone: true }).notNull(),
    lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).notNull(),
  },
  (table) => [
    uniqueIndex("people_user_email_idx").on(table.userId, table.email),
    // `listPeople` orders by recency.
    index("people_user_last_seen_idx").on(table.userId, table.lastSeenAt),
  ],
);

export const personMeetings = pgTable(
  "person_meetings",
  {
    personId: text("person_id")
      .notNull()
      .references(() => people.id, { onDelete: "cascade" }),
    eventId: text("event_id").notNull(),
    /* denormalized snapshot — no context reads another's tables */
    title: text("title").notNull(),
    startAt: timestamp("start_at", { withTimezone: true }).notNull(),
    endAt: timestamp("end_at", { withTimezone: true }).notNull(),
    allDay: boolean("all_day").notNull().default(false),
    /** `attendee | organizer` */
    role: text("role").notNull(),
  },
  (table) => [
    // The unique (personId, eventId) pair from the plan, as the pk.
    primaryKey({ columns: [table.personId, table.eventId] }),
    // The timeline read.
    index("person_meetings_person_start_idx").on(table.personId, table.startAt),
    // The projector's replace is delete-by-eventId.
    index("person_meetings_event_idx").on(table.eventId),
  ],
);

export const meetingNotes = pgTable(
  "meeting_notes",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    /** `granola | import | manual` */
    source: text("source").notNull(),
    title: text("title").notNull(),
    /** Markdown. */
    body: text("body").notNull(),
    /** The meeting time the note claims. */
    noteAt: timestamp("note_at", { withTimezone: true }).notNull(),
    /** Null = review tray. */
    eventId: text("event_id"),
    /** Content hash — re-import is idempotent. */
    externalRef: text("external_ref").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    uniqueIndex("meeting_notes_user_ref_idx").on(
      table.userId,
      table.externalRef,
    ),
    index("meeting_notes_user_note_at_idx").on(table.userId, table.noteAt),
  ],
);

export const notePeople = pgTable(
  "note_people",
  {
    noteId: text("note_id")
      .notNull()
      .references(() => meetingNotes.id, { onDelete: "cascade" }),
    personId: text("person_id")
      .notNull()
      .references(() => people.id, { onDelete: "cascade" }),
  },
  (table) => [primaryKey({ columns: [table.noteId, table.personId] })],
);

/** Deleted people stay deleted — the projector checks this before upserting. */
export const peopleSuppressions = pgTable(
  "people_suppressions",
  {
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    email: text("email").notNull(),
  },
  (table) => [primaryKey({ columns: [table.userId, table.email] })],
);

/** Single row: how far through `events.updated_at` the sweep has projected. */
export const peopleProjectionCursor = pgTable("people_projection_cursor", {
  id: text("id").primaryKey(),
  updatedThrough: timestamp("updated_through", { withTimezone: true }).notNull(),
});

export type PersonRow = typeof people.$inferSelect;
export type PersonMeetingRow = typeof personMeetings.$inferSelect;
export type MeetingNoteRow = typeof meetingNotes.$inferSelect;

/**
 * Provider address books decorate projected people by email — they never
 * create rows. Uninstalling drops the enrichment with the install.
 */
export const contactProfiles = pgTable(
  "contact_profiles",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    installId: text("install_id")
      .notNull()
      .references(() => appInstalls.id, { onDelete: "cascade" }),
    /** Normalized: trim + lowercase. */
    email: text("email").notNull(),
    displayName: text("display_name"),
    photoUrl: text("photo_url"),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    uniqueIndex("contact_profiles_user_email_idx").on(table.userId, table.email),
    index("contact_profiles_install_idx").on(table.installId),
  ],
);
