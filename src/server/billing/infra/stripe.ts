import Stripe from "stripe";

import { err, ok } from "@/server/shared";

import type { StripeEventInput, StripePort } from "../application";
import { type PaidPlan, checkoutFailed } from "../domain";

const PRICE_ENV: Record<PaidPlan, string> = {
  monthly: "STRIPE_PRICE_MONTHLY",
  annual: "STRIPE_PRICE_ANNUAL",
  lifetime: "STRIPE_PRICE_LIFETIME",
};

const priceFor = (plan: PaidPlan): string | null =>
  process.env[PRICE_ENV[plan]] ?? null;

const baseUrl = (): string =>
  (
    process.env.KLOQ_PUBLIC_URL ??
    process.env.BETTER_AUTH_URL ??
    "http://localhost:3000"
  ).replace(/\/$/, "");

/** Null without `STRIPE_SECRET_KEY` — self-host/dev runs without billing. */
export function makeStripePort(): StripePort | null {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) return null;
  const stripe = new Stripe(key);

  return {
    async createCustomer({ userId, email }) {
      const customer = await stripe.customers.create({
        email: email ?? undefined,
        metadata: { userId },
      });
      return customer.id;
    },

    async createCheckoutSession({ customerId, userId, plan }) {
      const price = priceFor(plan);
      if (!price) return err(checkoutFailed(`no price configured for ${plan}`));

      const session = await stripe.checkout.sessions.create({
        customer: customerId,
        client_reference_id: userId,
        mode: plan === "lifetime" ? "payment" : "subscription",
        line_items: [{ price, quantity: 1 }],
        automatic_tax: { enabled: true },
        success_url: `${baseUrl()}/pricing?welcome=1`,
        cancel_url: `${baseUrl()}/pricing`,
      });
      return session.url
        ? ok(session.url)
        : err(checkoutFailed("Stripe returned no session URL"));
    },

    async createPortalSession(customerId) {
      const session = await stripe.billingPortal.sessions.create({
        customer: customerId,
        return_url: `${baseUrl()}/settings`,
      });
      return ok(session.url);
    },

    planForPrice(priceId) {
      const plans: PaidPlan[] = ["monthly", "annual", "lifetime"];
      return plans.find((plan) => priceFor(plan) === priceId) ?? null;
    },
  };
}

/** Verify a webhook against the raw body; null = unverifiable, respond 400. */
export async function verifyStripeWebhook(
  rawBody: string,
  signature: string,
): Promise<StripeEventInput | null> {
  const key = process.env.STRIPE_SECRET_KEY;
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!key || !secret) return null;

  try {
    const event = await new Stripe(key).webhooks.constructEventAsync(
      rawBody,
      signature,
      secret,
    );
    return {
      id: event.id,
      type: event.type,
      payload: event.data.object as unknown as Record<string, unknown>,
    };
  } catch {
    return null;
  }
}
