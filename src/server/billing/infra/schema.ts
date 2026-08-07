/** Tables owned by the billing context. See PLAN.pro.md — "Bounded context 4". */

import { integer, pgTable, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core";

// Table-definition import for foreign keys only — no query joins these.
import { user } from "../../identity/infra/schema";

export const billingCustomers = pgTable(
  "billing_customers",
  {
    userId: text("user_id")
      .primaryKey()
      .references(() => user.id, { onDelete: "cascade" }),
    stripeCustomerId: text("stripe_customer_id").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    // Webhooks resolve a Stripe customer back to a user.
    uniqueIndex("billing_customers_stripe_idx").on(table.stripeCustomerId),
  ],
);

export const billingSubscriptions = pgTable("billing_subscriptions", {
  userId: text("user_id")
    .primaryKey()
    .references(() => user.id, { onDelete: "cascade" }),
  /** Null for lifetime. */
  stripeSubscriptionId: text("stripe_subscription_id"),
  /** `monthly | annual | lifetime` */
  plan: text("plan").notNull(),
  /** `active | past_due | canceled` */
  status: text("status").notNull(),
  currentPeriodEnd: timestamp("current_period_end", { withTimezone: true }),
  updatedFromEventAt: timestamp("updated_from_event_at", {
    withTimezone: true,
  }).notNull(),
});

/** The idempotency ledger; apply is a no-op if the id exists. */
export const billingProcessedEvents = pgTable("billing_processed_events", {
  stripeEventId: text("stripe_event_id").primaryKey(),
  processedAt: timestamp("processed_at", { withTimezone: true }).notNull(),
});

/** The no-clawback mechanism: only ever raised, read by the entitlements query. */
export const entitlementFloors = pgTable("entitlement_floors", {
  userId: text("user_id")
    .primaryKey()
    .references(() => user.id, { onDelete: "cascade" }),
  maxConnections: integer("max_connections").notNull(),
});

export type BillingCustomerRow = typeof billingCustomers.$inferSelect;
export type BillingSubscriptionRow = typeof billingSubscriptions.$inferSelect;
