/**
 * GET /api/checkout — sends the buyer to a fresh Stripe Checkout Session.
 * Keyless deployments fall back to the registry docs so the link never 500s.
 */

import { redirect } from "next/navigation";
import type { NextRequest } from "next/server";
import { PRICE } from "@/components/landing/tiers";
import { stripe, stripeConfigured } from "@/lib/stripe";

export async function GET(request: NextRequest) {
  // Link prefetches must not mint checkout sessions.
  if (request.headers.get("next-router-prefetch") || request.headers.get("purpose") === "prefetch") {
    return new Response(null, { status: 204 });
  }
  if (!stripeConfigured()) redirect("/docs/registry");

  const origin = request.nextUrl.origin;
  const priceId = process.env.KLOQ_STRIPE_PRICE_ID;
  const session = await stripe().checkout.sessions.create({
    mode: "payment",
    line_items: [
      priceId
        ? { price: priceId, quantity: 1 }
        : {
            price_data: {
              currency: "usd",
              unit_amount: PRICE.amount * 100,
              product_data: {
                name: "kloq Source",
                description: "The whole calendar as source in your repo, through the shadcn registry. One-time, per team.",
              },
            },
            quantity: 1,
          },
    ],
    customer_creation: "always",
    invoice_creation: { enabled: true },
    allow_promotion_codes: true,
    integration_identifier: "kloq-source-vqmzhwbt",
    metadata: { kloq: "source", kloq_license: "1.0-2026-09-01" },
    success_url: `${origin}/registry/welcome?session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${origin}/pricing`,
  });

  redirect(session.url ?? "/pricing");
}
