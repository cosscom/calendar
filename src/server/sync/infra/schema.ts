/**
 * Tables owned by the sync (calendar-capability) context. The install itself
 * lives in `app_installs` (apps context); what stays here is calendar-scoped
 * state — cursors and watch channels are per-calendar on every provider —
 * plus the outbound push queue.
 */

import {
  index,
  integer,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";

// FK-only imports — no query joins across contexts.
import { appInstalls } from "../../apps/infra/schema";
import { calendars } from "../../scheduling/infra/schema";

export const connectionCalendars = pgTable(
  "connection_calendars",
  {
    id: text("id").primaryKey(),
    /** Physical column keeps its old name; the FK re-points to installs. */
    installId: text("connection_id")
      .notNull()
      .references(() => appInstalls.id, { onDelete: "cascade" }),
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
      table.installId,
      table.externalCalendarId,
    ),
    // The webhook route resolves a ping by channel id.
    index("connection_calendars_watch_channel_idx").on(table.watchChannelId),
  ],
);

/**
 * Outbound push queue. A row means "this event needs pushing"; the drain
 * derives the op from the event's current state, so bursts coalesce via the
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

export type ConnectionCalendarRow = typeof connectionCalendars.$inferSelect;
export type OutboxRow = typeof outbox.$inferSelect;
