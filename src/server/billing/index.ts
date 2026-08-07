/**
 * Public surface of the Billing context. `import { billing, getEntitlements }
 * from "@/server/billing"` is the only entry point the app layer may use.
 */

import "server-only";

import type { UserId } from "@/server/shared";
// Infra may cross contexts (see the dependency rule): the floor rule needs
// sync's connection count, taken from the repository rather than sync's
// barrel to keep the composition acyclic.
import { DrizzleConnectionRepository } from "@/server/sync/infra/repositories";

import {
  type BillingPorts,
  type CheckoutInput,
  type StripeEventInput,
  applyStripeEvent,
  getEntitlements as getEntitlementsUseCase,
  openPortal,
  startCheckout,
} from "./application";
import type { Entitlements, Plan } from "./domain";
import { DrizzleBillingRepository } from "./infra/repositories";
import { makeStripePort } from "./infra/stripe";

export type {
  BillingError,
  Entitlements,
  PaidPlan,
  Plan,
  SubscriptionStatus,
} from "./domain";
export type { CheckoutInput, StripeEventInput } from "./application";
export { verifyStripeWebhook } from "./infra/stripe";

export function makeBillingService(ports: BillingPorts) {
  return {
    getEntitlements: (userId: UserId) => getEntitlementsUseCase(ports, userId),
    startCheckout: (input: CheckoutInput) => startCheckout(ports, input),
    openPortal: (input: { userId: UserId; email: string | null }) =>
      openPortal(ports, input),
    applyStripeEvent: (event: StripeEventInput) =>
      applyStripeEvent(ports, event),
    ports,
  };
}

export type BillingService = ReturnType<typeof makeBillingService>;

const syncConnections = new DrizzleConnectionRepository();

export const billing: BillingService = makeBillingService({
  repo: new DrizzleBillingRepository(),
  stripe: makeStripePort(),
  connectionCounts: {
    countActiveAuthed: (userId) => syncConnections.countActiveAuthed(userId),
  },
  now: () => new Date(),
});

/** The entitlements port other contexts depend on. */
export async function getEntitlements(userId: UserId): Promise<Entitlements> {
  return billing.getEntitlements(userId);
}

/** False on installs without Stripe env — pricing renders the penciled-in card. */
export function isBillingConfigured(): boolean {
  return billing.ports.stripe !== null;
}

/** The user's current plan, for surfaces that say "you're on Pro". */
export async function currentPlan(userId: UserId): Promise<Plan> {
  const subscription = await billing.ports.repo.findSubscription(userId);
  return subscription?.status === "active" ? subscription.plan : "free";
}
