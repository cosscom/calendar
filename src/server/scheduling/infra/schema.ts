/**
 * Tables owned by the scheduling context. Added to the `src/db/schema.ts`
 * barrel; no other context reads them.
 *
 * ## Why the instants are one pair of `timestamptz` columns
 *
 * The domain's `Event` is a union: a timed event carries offset-qualified
 * instants, an all-day event carries date-only strings with an **exclusive**
 * end. The obvious storage is two pairs of columns (`start_at`/`end_at` and
 * `start_date`/`end_date`), one per arm — and it is the wrong one, for two
 * reasons:
 *
 *  1. Every range query would need `COALESCE` over both pairs, or two indexes
 *     and a `UNION`. The single most important read in this context ("events
 *     overlapping this week") would be the one paying for the modelling.
 *  2. It stores the same fact twice for an all-day event that someone later
 *     converts to timed, and lets the two pairs drift.
 *
 * So: **one pair of `timestamptz` columns, plus an `all_day` flag.** An
 * all-day event is stored at UTC midnight, which is exactly what the domain's
 * `parseInstant` already does with a date-only string and exactly the anchor
 * `eventInterval` uses for overlap. Date-only ⇄ UTC-midnight is a bijection,
 * so the round-trip is lossless: `toDateOnly(startAt)` gives back the very
 * string that was written. The exclusive end survives untouched — a one-day
 * banner is `[2026-08-07T00:00Z, 2026-08-08T00:00Z)`, which is both the
 * domain's interval and the row.
 *
 * The alternative (a `date` column for the all-day arm) would round-trip just
 * as exactly but costs the unified index, and the flag has to exist either way
 * to reconstruct the union. `all_day` is the discriminant in both worlds; this
 * way it is the *only* thing that differs between the arms.
 */

import { relations, sql } from "drizzle-orm";
import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";

// The one place scheduling touches identity's schema: a foreign key needs the
// referenced column object. This is an import of a *table definition*, not a
// read of another context's data — no query in this context joins `user`.
// Relative, like the barrel: Drizzle Kit loads this file outside Next and
// resolves no `@/` alias.
import { user } from "../../identity/infra/schema";

export const calendars = pgTable(
  "calendars",
  {
    id: text("id").primaryKey(),
    ownerId: text("owner_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    /** Palette key (`blue` | `violet` | `emerald` | `amber` | `rose`), not a hex. */
    color: text("color").notNull(),
    /** `native` today; `mirrored` arrives with sync in milestone 3. */
    kind: text("kind").notNull().default("native"),
    /**
     * The calendar first-run provisioning made. Exactly one per user — see the
     * unique index below, which is the actual guarantee.
     */
    isPrimary: boolean("is_primary").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    // Every calendar read is "this user's calendars"; `created_at` makes the
    // order stable, which is what `findPrimaryByOwner` relies on.
    index("calendars_owner_idx").on(table.ownerId, table.createdAt),
    // A user has exactly ONE primary calendar, and the database is what makes
    // that true. `ensureUserProvisioned` runs on every page load; two of them
    // racing (a double-clicked sign-up, two tabs opened at once) would both
    // read "no calendar" and both insert one. A partial unique index turns the
    // loser of that race into a conflict the insert can absorb, which is the
    // only version of this that is actually safe — an application-level check
    // can always be overtaken between its read and its write.
    //
    // Partial, and on `is_primary` rather than on `kind`: a user may own any
    // number of `native` calendars (they can make them), and `mirrored` ones
    // arrive in milestone 3. It is the *provisioned* calendar that is unique.
    uniqueIndex("calendars_owner_primary_idx")
      .on(table.ownerId)
      .where(sql`${table.isPrimary}`),
  ],
);

export const events = pgTable(
  "events",
  {
    id: text("id").primaryKey(),
    calendarId: text("calendar_id")
      .notNull()
      .references(() => calendars.id, { onDelete: "cascade" }),
    // Denormalised from the calendar on purpose: every authorisation check and
    // every range query is scoped by owner, and an index on a column beats a
    // join for the read that happens on every page load.
    ownerId: text("owner_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    description: text("description"),
    /** Null means "inherit the calendar's colour" — the component's rule. */
    color: text("color"),
    /**
     * The optional event-model bag (location, attendees, rrule, …) as one
     * jsonb value — see `domain/event.ts` `EventExtras`. `rrule` inside it
     * makes an event a recurring MASTER, which the range query must treat as
     * unbounded on the right.
     */
    extras: jsonb("extras"),

    allDay: boolean("all_day").notNull().default(false),
    /** See the file header: UTC midnight when `all_day`. */
    startAt: timestamp("start_at", { withTimezone: true }).notNull(),
    /** Exclusive, for both arms. */
    endAt: timestamp("end_at", { withTimezone: true }).notNull(),
    /**
     * The offset the event's start was written with (`"+01:00"`, `"Z"`).
     * `timestamptz` stores an instant, not an offset, so without this a
     * `09:00+01:00` event would come back as `08:00Z` — the same moment, but
     * not the same string the component wrote. Keeping the offset makes the
     * round-trip byte-exact.
     */
    startOffset: text("start_offset"),
    endOffset: text("end_offset"),

    /* ── origin: null provider means `{ type: "local" }` ── */
    provider: text("provider"),
    externalId: text("external_id"),
    etag: text("etag"),

    /**
     * Tombstone. Written now so milestone 4 needs no migration: once deletes
     * have to be pushed to a provider, a delete sets this and the row is
     * hard-deleted on ack. Today's delete is still a hard delete and this
     * column is always null.
     */
    deletedAt: timestamp("deleted_at", { withTimezone: true }),

    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    // The range query: `calendar_id = ? AND start_at < ? AND end_at > ?`.
    index("events_calendar_start_idx").on(table.calendarId, table.startAt),
    // The same query when it is not narrowed to specific calendars.
    index("events_owner_start_idx").on(table.ownerId, table.startAt),
    // Inbound sync upserts by `(provider, externalId)`; the unique index is
    // what makes that an upsert rather than a read-then-write race. Postgres
    // treats nulls as distinct, so local events are unconstrained.
    uniqueIndex("events_provider_external_idx").on(
      table.provider,
      table.externalId,
    ),
  ],
);

export const userPreferences = pgTable("user_preferences", {
  userId: text("user_id")
    .primaryKey()
    .references(() => user.id, { onDelete: "cascade" }),
  /**
   * `set null` rather than `cascade`: deleting a calendar must not delete the
   * user's preferences row, and the application already falls back to the
   * native calendar when this is null.
   */
  defaultCalendarId: text("default_calendar_id").references(
    () => calendars.id,
    { onDelete: "set null" },
  ),
  /** When the user finished (or skipped) first-run onboarding. */
  onboardedAt: timestamp("onboarded_at", { withTimezone: true }),
  /** IANA zone the calendar grid is drawn in; null = the browser's own. */
  displayTimeZone: text("display_time_zone"),
  /**
   * Extra IANA zones rendered as gutter columns beside the main axis.
   * jsonb rather than text[]: it round-trips through the mapper as a plain
   * string array with no driver-specific array handling.
   */
  secondaryTimeZones: jsonb("secondary_time_zones").$type<string[]>(),
  /** 0 Sunday · 1 Monday · 6 Saturday; null = the calendar's default. */
  weekStartsOn: integer("week_starts_on"),
  /** Draw Saturday/Sunday columns; null = the calendar's default (true). */
  showWeekends: boolean("show_weekends"),
  /** Draw events the user declined; null = the calendar's default (true). */
  showDeclinedEvents: boolean("show_declined_events"),
  /**
   * Keyboard overrides, action id → key (or null = unbound). The VOCABULARY
   * belongs to the calendar component (`kloq`'s keymap table) — the server
   * stores it opaquely with shape caps and the client ignores entries it no
   * longer recognises, so the two can version independently.
   */
  keymap: jsonb("keymap").$type<Record<string, string | null>>(),
  createdAt: timestamp("created_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .defaultNow()
    .$onUpdate(() => new Date())
    .notNull(),
});

export const calendarRelations = relations(calendars, ({ many }) => ({
  events: many(events),
}));

export const eventRelations = relations(events, ({ one }) => ({
  calendar: one(calendars, {
    fields: [events.calendarId],
    references: [calendars.id],
  }),
}));

export type CalendarRow = typeof calendars.$inferSelect;
export type EventRow = typeof events.$inferSelect;
export type UserPreferencesRow = typeof userPreferences.$inferSelect;
