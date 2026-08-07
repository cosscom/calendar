import { type UserId, err, ok } from "@/server/shared";

import {
  type BillingSubscription,
  type PaidPlan,
  checkoutFailed,
} from "../../domain";
import type {
  BillingPorts,
  BillingRepository,
  StripePort,
} from "../ports";

export class FakeBillingRepository implements BillingRepository {
  readonly customers = new Map<string, string>();
  readonly subscriptions = new Map<string, BillingSubscription>();
  readonly processedEvents = new Set<string>();
  readonly floors = new Map<string, number>();
  saves = 0;

  async findCustomer(userId: UserId): Promise<string | null> {
    return this.customers.get(userId) ?? null;
  }

  async saveCustomer(userId: UserId, stripeCustomerId: string): Promise<void> {
    this.customers.set(userId, stripeCustomerId);
  }

  async findUserByStripeCustomer(
    stripeCustomerId: string,
  ): Promise<UserId | null> {
    for (const [userId, customer] of this.customers) {
      if (customer === stripeCustomerId) return userId as UserId;
    }
    return null;
  }

  async findSubscription(userId: UserId): Promise<BillingSubscription | null> {
    return this.subscriptions.get(userId) ?? null;
  }

  async saveSubscription(subscription: BillingSubscription): Promise<void> {
    this.saves += 1;
    this.subscriptions.set(subscription.userId, subscription);
  }

  async hasProcessedEvent(stripeEventId: string): Promise<boolean> {
    return this.processedEvents.has(stripeEventId);
  }

  async markEventProcessed(stripeEventId: string): Promise<void> {
    this.processedEvents.add(stripeEventId);
  }

  async findFloor(userId: UserId): Promise<number | null> {
    return this.floors.get(userId) ?? null;
  }

  async raiseFloor(userId: UserId, maxConnections: number): Promise<void> {
    this.floors.set(
      userId,
      Math.max(this.floors.get(userId) ?? 0, maxConnections),
    );
  }
}

export class FakeStripePort implements StripePort {
  /** priceId → plan; mirrors the env-derived mapping in infra. */
  readonly prices = new Map<string, PaidPlan>([
    ["price_monthly", "monthly"],
    ["price_annual", "annual"],
    ["price_lifetime", "lifetime"],
  ]);
  checkoutUrl: string | null = "https://checkout.stripe.test/session";
  portalUrl = "https://billing.stripe.test/portal";
  private n = 0;

  async createCustomer(): Promise<string> {
    return `cus_${++this.n}`;
  }

  async createCheckoutSession() {
    return this.checkoutUrl
      ? ok(this.checkoutUrl)
      : err(checkoutFailed("no session URL"));
  }

  async createPortalSession() {
    return ok(this.portalUrl);
  }

  planForPrice(priceId: string): PaidPlan | null {
    return this.prices.get(priceId) ?? null;
  }
}

export interface FakeBillingPorts extends BillingPorts {
  readonly repo: FakeBillingRepository;
  readonly connectionCounts: { count: number; countActiveAuthed(userId: UserId): Promise<number> };
}

export function makeFakeBillingPorts(
  options: { stripe?: StripePort | null } = {},
): FakeBillingPorts {
  const counts = {
    count: 0,
    async countActiveAuthed(): Promise<number> {
      return counts.count;
    },
  };
  return {
    repo: new FakeBillingRepository(),
    stripe: options.stripe === undefined ? new FakeStripePort() : options.stripe,
    connectionCounts: counts,
    now: () => new Date("2026-08-07T12:00:00Z"),
  };
}
