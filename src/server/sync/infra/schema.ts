/**
 * Tables owned by the sync context. Sync state (cursor, watch channel) lives
 * on the calendar row, not the connection — a Google sync token and watch
 * channel are scoped to a calendarId, not the account.
 */

import {
  index,
  integer,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";

// Table-definition imports for foreign keys only — no query joins these.
import { account, user } from "../../identity/infra/schema";
import { calendars } from "../../scheduling/infra/schema";

export const calendarConnections = pgTable(
  "calendar_connections",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    provider: text("provider").notNull(),
    /** Null for unauthenticated sources (ICS feeds). */
    accountId: text("account_id").references(() => account.id, {
      onDelete: "cascade",
    }),
    accountLabel: text("account_label").notNull(),
    /** `active | expired | revoked | error` */
    status: text("status").notNull().default("active"),
    lastError: text("last_error"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    index("calendar_connections_user_idx").on(table.userId),
    // Reconnecting updates the existing grant, never mints a second one.
    uniqueIndex("calendar_connections_account_idx").on(table.accountId),
  ],
);

export const connectionCalendars = pgTable(
  "connection_calendars",
  {
    id: text("id").primaryKey(),
    connectionId: text("connection_id")
      .notNull()
      .references(() => calendarConnections.id, { onDelete: "cascade" }),
    externalCalendarId: text("external_calendar_id").notNull(),
    calendarId: text("calendar_id")
      .notNull()
      .references(() => calendars.id, { onDelete: "cascade" }),
    syncToken: text("sync_token"),
    watchChannelId: text("watch_channel_id"),
    watchResourceId: text("watch_resource_id"),
    watchExpiresAt: timestamp("watch_expires_at", { withTimezone: true }),
    watchToken: text("watch_token"),
    lastSyncedAt: timestamp("last_synced_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    uniqueIndex("connection_calendars_connection_external_idx").on(
      table.connectionId,
      table.externalCalendarId,
    ),
    // The webhook route resolves a ping by channel id.
    index("connection_calendars_watch_channel_idx").on(table.watchChannelId),
  ],
);

/**
 * Outbound push queue. A row means "this event needs pushing"; the drain
 * derives the operation from the event's current state (tombstoned → delete,
 * no externalId → create, else patch), so bursts of edits coalesce via the
 * unique index. Scheduling's repositories write here in the same transaction
 * as the event row (infra may cross contexts; see the dependency rule).
 */
export const outbox = pgTable(
  "outbox",
  {
    id: text("id").primaryKey(),
    eventId: text("event_id").notNull(),
    attempts: integer("attempts").notNull().default(0),
    lastError: text("last_error"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [uniqueIndex("outbox_event_idx").on(table.eventId)],
);

export type CalendarConnectionRow = typeof calendarConnections.$inferSelect;
export type ConnectionCalendarRow = typeof connectionCalendars.$inferSelect;
export type OutboxRow = typeof outbox.$inferSelect;
