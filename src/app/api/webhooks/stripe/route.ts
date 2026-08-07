import { NextResponse, type NextRequest } from "next/server";

import { verifyStripeWebhook } from "@/server/billing";
import { stripeEventReceived } from "@/server/billing/inngest";
// Pragmatic cross-context import: the app runs one Inngest client, owned by sync for now.
import { inngest } from "@/server/sync/inngest/client";

/**
 * Stripe webhook receiver. Verify the signature against the raw body, hand
 * the event to Inngest, respond 200 fast — the apply (idempotent, retried)
 * never runs inline.
 */
export async function POST(request: NextRequest) {
  const signature = request.headers.get("stripe-signature");
  if (!signature) return new NextResponse(null, { status: 400 });

  const event = await verifyStripeWebhook(await request.text(), signature);
  if (!event) return new NextResponse(null, { status: 400 });

  await inngest.send(stripeEventReceived.create(event));
  return new NextResponse(null, { status: 200 });
}
