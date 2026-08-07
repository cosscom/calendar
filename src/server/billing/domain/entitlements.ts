import type { UserId } from "@/server/shared";

export type Plan = "free" | "monthly" | "annual" | "lifetime";
export type PaidPlan = Exclude<Plan, "free">;
export type SubscriptionStatus = "active" | "past_due" | "canceled";

export interface Entitlements {
  readonly maxConnections: number;
  readonly contacts: boolean;
}

export interface BillingSubscription {
  readonly userId: UserId;
  /** Null for lifetime — there is no Stripe subscription behind it. */
  readonly stripeSubscriptionId: string | null;
  readonly plan: PaidPlan;
  readonly status: SubscriptionStatus;
  readonly currentPeriodEnd: Date | null;
  readonly updatedFromEventAt: Date;
}

export const FREE_MAX_CONNECTIONS = 1;
/** Soft abuse cap, not a marketed number. */
export const PRO_MAX_CONNECTIONS = 10;

/** The whole business model in one function. */
export function entitlementsFor(plan: Plan, floor: number | null): Entitlements {
  const pro = plan !== "free";
  return {
    maxConnections: Math.max(
      pro ? PRO_MAX_CONNECTIONS : FREE_MAX_CONNECTIONS,
      floor ?? 0,
    ),
    contacts: pro,
  };
}
