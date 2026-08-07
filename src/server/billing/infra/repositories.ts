import { eq, sql } from "drizzle-orm";

import { db as defaultDb, type Db } from "@/db/client";
import { type UserId, asUserId } from "@/server/shared";

import type { BillingRepository } from "../application";
import {
  type BillingSubscription,
  type PaidPlan,
  type SubscriptionStatus,
} from "../domain";
import {
  type BillingSubscriptionRow,
  billingCustomers,
  billingProcessedEvents,
  billingSubscriptions,
  entitlementFloors,
} from "./schema";

function toSubscription(row: BillingSubscriptionRow): BillingSubscription {
  return {
    userId: asUserId(row.userId),
    stripeSubscriptionId: row.stripeSubscriptionId,
    plan: row.plan as PaidPlan,
    status: row.status as SubscriptionStatus,
    currentPeriodEnd: row.currentPeriodEnd,
    updatedFromEventAt: row.updatedFromEventAt,
  };
}

export class DrizzleBillingRepository implements BillingRepository {
  constructor(private readonly db: Db = defaultDb) {}

  async findCustomer(userId: UserId): Promise<string | null> {
    const [row] = await this.db
      .select({ stripeCustomerId: billingCustomers.stripeCustomerId })
      .from(billingCustomers)
      .where(eq(billingCustomers.userId, userId))
      .limit(1);
    return row?.stripeCustomerId ?? null;
  }

  async saveCustomer(userId: UserId, stripeCustomerId: string): Promise<void> {
    await this.db
      .insert(billingCustomers)
      .values({ userId, stripeCustomerId })
      .onConflictDoUpdate({
        target: billingCustomers.userId,
        set: { stripeCustomerId },
      });
  }

  async findUserByStripeCustomer(
    stripeCustomerId: string,
  ): Promise<UserId | null> {
    const [row] = await this.db
      .select({ userId: billingCustomers.userId })
      .from(billingCustomers)
      .where(eq(billingCustomers.stripeCustomerId, stripeCustomerId))
      .limit(1);
    return row ? asUserId(row.userId) : null;
  }

  async findSubscription(userId: UserId): Promise<BillingSubscription | null> {
    const [row] = await this.db
      .select()
      .from(billingSubscriptions)
      .where(eq(billingSubscriptions.userId, userId))
      .limit(1);
    return row ? toSubscription(row) : null;
  }

  async saveSubscription(subscription: BillingSubscription): Promise<void> {
    const values = {
      userId: subscription.userId,
      stripeSubscriptionId: subscription.stripeSubscriptionId,
      plan: subscription.plan,
      status: subscription.status,
      currentPeriodEnd: subscription.currentPeriodEnd,
      updatedFromEventAt: subscription.updatedFromEventAt,
    };
    await this.db
      .insert(billingSubscriptions)
      .values(values)
      .onConflictDoUpdate({
        target: billingSubscriptions.userId,
        set: {
          stripeSubscriptionId: values.stripeSubscriptionId,
          plan: values.plan,
          status: values.status,
          currentPeriodEnd: values.currentPeriodEnd,
          updatedFromEventAt: values.updatedFromEventAt,
        },
      });
  }

  async hasProcessedEvent(stripeEventId: string): Promise<boolean> {
    const [row] = await this.db
      .select({ id: billingProcessedEvents.stripeEventId })
      .from(billingProcessedEvents)
      .where(eq(billingProcessedEvents.stripeEventId, stripeEventId))
      .limit(1);
    return Boolean(row);
  }

  async markEventProcessed(stripeEventId: string, at: Date): Promise<void> {
    await this.db
      .insert(billingProcessedEvents)
      .values({ stripeEventId, processedAt: at })
      .onConflictDoNothing();
  }

  async findFloor(userId: UserId): Promise<number | null> {
    const [row] = await this.db
      .select({ maxConnections: entitlementFloors.maxConnections })
      .from(entitlementFloors)
      .where(eq(entitlementFloors.userId, userId))
      .limit(1);
    return row?.maxConnections ?? null;
  }

  async raiseFloor(userId: UserId, maxConnections: number): Promise<void> {
    await this.db
      .insert(entitlementFloors)
      .values({ userId, maxConnections })
      .onConflictDoUpdate({
        target: entitlementFloors.userId,
        set: {
          maxConnections: sql`greatest(${entitlementFloors.maxConnections}, ${maxConnections})`,
        },
      });
  }
}
