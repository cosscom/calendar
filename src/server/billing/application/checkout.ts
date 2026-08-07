import { type Result, type UserId, err, mapResult, ok } from "@/server/shared";

import { type BillingError, type PaidPlan, billingNotConfigured } from "../domain";
import type { BillingPorts, StripePort } from "./ports";

async function ensureCustomer(
  billing: BillingPorts,
  stripe: StripePort,
  userId: UserId,
  email: string | null,
): Promise<string> {
  const existing = await billing.repo.findCustomer(userId);
  if (existing) return existing;
  const customerId = await stripe.createCustomer({ userId, email });
  await billing.repo.saveCustomer(userId, customerId);
  return customerId;
}

export interface CheckoutInput {
  readonly userId: UserId;
  readonly email: string | null;
  readonly plan: PaidPlan;
}

export async function startCheckout(
  billing: BillingPorts,
  input: CheckoutInput,
): Promise<Result<{ url: string }, BillingError>> {
  if (!billing.stripe) return err(billingNotConfigured());

  const customerId = await ensureCustomer(
    billing,
    billing.stripe,
    input.userId,
    input.email,
  );
  const session = await billing.stripe.createCheckoutSession({
    customerId,
    userId: input.userId,
    plan: input.plan,
  });
  return mapResult(session, (url) => ({ url }));
}

export async function openPortal(
  billing: BillingPorts,
  input: { userId: UserId; email: string | null },
): Promise<Result<{ url: string }, BillingError>> {
  if (!billing.stripe) return err(billingNotConfigured());

  const customerId = await ensureCustomer(
    billing,
    billing.stripe,
    input.userId,
    input.email,
  );
  const session = await billing.stripe.createPortalSession(customerId);
  return session.ok ? ok({ url: session.value }) : session;
}
