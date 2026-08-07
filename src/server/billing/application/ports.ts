import type { Result, UserId } from "@/server/shared";

import type { BillingError, BillingSubscription, PaidPlan } from "../domain";

export interface BillingRepository {
  findCustomer(userId: UserId): Promise<string | null>;
  saveCustomer(userId: UserId, stripeCustomerId: string): Promise<void>;
  findUserByStripeCustomer(stripeCustomerId: string): Promise<UserId | null>;

  findSubscription(userId: UserId): Promise<BillingSubscription | null>;
  saveSubscription(subscription: BillingSubscription): Promise<void>;

  hasProcessedEvent(stripeEventId: string): Promise<boolean>;
  markEventProcessed(stripeEventId: string, at: Date): Promise<void>;

  findFloor(userId: UserId): Promise<number | null>;
  /** Only ever raises — `max(existing, maxConnections)`. */
  raiseFloor(userId: UserId, maxConnections: number): Promise<void>;
}

export interface StripePort {
  createCustomer(input: {
    userId: UserId;
    email: string | null;
  }): Promise<string>;
  createCheckoutSession(input: {
    customerId: string;
    userId: UserId;
    plan: PaidPlan;
  }): Promise<Result<string, BillingError>>;
  createPortalSession(customerId: string): Promise<Result<string, BillingError>>;
  planForPrice(priceId: string): PaidPlan | null;
}

/** Narrow view of sync's connections — what the downgrade floor rule needs. */
export interface ConnectionCountPort {
  countActiveAuthed(userId: UserId): Promise<number>;
}

export interface BillingPorts {
  readonly repo: BillingRepository;
  /** Null when `STRIPE_SECRET_KEY` is absent — self-host/dev, unmetered. */
  readonly stripe: StripePort | null;
  readonly connectionCounts: ConnectionCountPort;
  readonly now: () => Date;
}
