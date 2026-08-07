import {
  type Result,
  type UserId,
  asUserId,
  err,
  ok,
} from "@/server/shared";

import {
  type BillingError,
  type BillingSubscription,
  type PaidPlan,
  type SubscriptionStatus,
  billingNotConfigured,
} from "../domain";
import type { BillingPorts } from "./ports";

/** The webhook's parsed envelope; `payload` is Stripe's `event.data.object`. */
export interface StripeEventInput {
  readonly id: string;
  readonly type: string;
  readonly payload: Record<string, unknown>;
}

const str = (value: unknown): string | null =>
  typeof value === "string" ? value : null;

/** `customer` arrives as an id string or an expanded object. */
function customerId(payload: Record<string, unknown>): string | null {
  const customer = payload["customer"];
  if (typeof customer === "string") return customer;
  if (customer && typeof customer === "object") {
    return str((customer as Record<string, unknown>)["id"]);
  }
  return null;
}

interface SubscriptionPayload {
  readonly stripeSubscriptionId: string | null;
  readonly priceId: string | null;
  readonly stripeStatus: string | null;
  readonly currentPeriodEnd: Date | null;
}

function parseSubscription(payload: Record<string, unknown>): SubscriptionPayload {
  const items = payload["items"] as Record<string, unknown> | undefined;
  const data = Array.isArray(items?.["data"]) ? items["data"] : [];
  const item = (data[0] ?? {}) as Record<string, unknown>;
  const price = (item["price"] ?? {}) as Record<string, unknown>;
  // Basil moved current_period_end onto the item; accept either shape.
  const periodEnd = item["current_period_end"] ?? payload["current_period_end"];
  return {
    stripeSubscriptionId: str(payload["id"]),
    priceId: str(price["id"]),
    stripeStatus: str(payload["status"]),
    currentPeriodEnd:
      typeof periodEnd === "number" ? new Date(periodEnd * 1000) : null,
  };
}

function toStatus(stripeStatus: string | null): SubscriptionStatus {
  switch (stripeStatus) {
    case "active":
    case "trialing":
      return "active";
    case "past_due":
    case "unpaid":
      return "past_due";
    default:
      return "canceled";
  }
}

/**
 * Idempotent per Stripe event id, and every write is itself idempotent
 * (upserts and a max()-only floor), so a crash between apply and the ledger
 * write is safe to retry.
 */
export async function applyStripeEvent(
  billing: BillingPorts,
  event: StripeEventInput,
): Promise<Result<{ applied: boolean }, BillingError>> {
  if (!billing.stripe) return err(billingNotConfigured());
  if (await billing.repo.hasProcessedEvent(event.id)) {
    return ok({ applied: false });
  }

  const applied =
    event.type === "checkout.session.completed"
      ? await applyCheckoutCompleted(billing, event.payload)
      : event.type === "customer.subscription.created" ||
          event.type === "customer.subscription.updated" ||
          event.type === "customer.subscription.deleted"
        ? await applySubscriptionEvent(billing, event)
        : false;

  await billing.repo.markEventProcessed(event.id, billing.now());
  return ok({ applied });
}

async function resolveUser(
  billing: BillingPorts,
  payload: Record<string, unknown>,
): Promise<UserId | null> {
  const reference = str(payload["client_reference_id"]);
  if (reference) return asUserId(reference);
  const customer = customerId(payload);
  return customer
    ? await billing.repo.findUserByStripeCustomer(customer)
    : null;
}

/** Lifetime is a one-off payment; subscriptions arrive via their own events. */
async function applyCheckoutCompleted(
  billing: BillingPorts,
  payload: Record<string, unknown>,
): Promise<boolean> {
  if (str(payload["mode"]) !== "payment") return false;
  const userId = await resolveUser(billing, payload);
  if (!userId) return false;

  await billing.repo.saveSubscription({
    userId,
    stripeSubscriptionId: null,
    plan: "lifetime",
    status: "active",
    currentPeriodEnd: null,
    updatedFromEventAt: billing.now(),
  });
  return true;
}

async function applySubscriptionEvent(
  billing: BillingPorts,
  event: StripeEventInput,
): Promise<boolean> {
  const userId = await resolveUser(billing, event.payload);
  if (!userId) return false;

  const previous = await billing.repo.findSubscription(userId);
  if (previous?.plan === "lifetime") return false;

  const parsed = parseSubscription(event.payload);
  const plan: PaidPlan | null =
    (parsed.priceId ? billing.stripe?.planForPrice(parsed.priceId) : null) ??
    previous?.plan ??
    null;
  if (!plan) return false;

  const status: SubscriptionStatus =
    event.type === "customer.subscription.deleted"
      ? "canceled"
      : toStatus(parsed.stripeStatus);

  const lapsed = status === "canceled" || status === "past_due";
  if (lapsed && previous?.status === "active") {
    const inUse = await billing.connectionCounts.countActiveAuthed(userId);
    if (inUse > 0) await billing.repo.raiseFloor(userId, inUse);
  }

  const subscription: BillingSubscription = {
    userId,
    stripeSubscriptionId: parsed.stripeSubscriptionId,
    plan,
    status,
    currentPeriodEnd: parsed.currentPeriodEnd,
    updatedFromEventAt: billing.now(),
  };
  await billing.repo.saveSubscription(subscription);
  return true;
}
