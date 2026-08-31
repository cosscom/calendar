/**
 * Stripe webhook: a completed checkout licenses the customer and emails the
 * token; a full refund or dispute revokes the license.
 */

import type Stripe from "stripe";
import { sendTokenEmail } from "@/lib/registry-email";
import { currentToken, ensureLicensed, revokeLicense } from "@/lib/registry-license";
import { stripe } from "@/lib/stripe";

export async function POST(request: Request) {
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  const signature = request.headers.get("stripe-signature");
  if (!secret || !signature) return new Response("Webhook not configured", { status: 400 });

  let event: Stripe.Event;
  try {
    event = stripe().webhooks.constructEvent(await request.text(), signature, secret);
  } catch {
    return new Response("Invalid signature", { status: 400 });
  }

  switch (event.type) {
    case "checkout.session.completed":
    case "checkout.session.async_payment_succeeded": {
      const session = event.data.object;
      const customerId = typeof session.customer === "string" ? session.customer : session.customer?.id;
      if (!customerId || session.metadata?.kloq !== "source" || session.payment_status === "unpaid") break;
      const license = await ensureLicensed(customerId);
      const to = session.customer_details?.email ?? license.email;
      if (to) await sendTokenEmail(to, currentToken(license));
      break;
    }
    case "charge.refunded": {
      const charge = event.data.object;
      if (charge.refunded && typeof charge.customer === "string") await revokeLicense(charge.customer);
      break;
    }
    case "charge.dispute.created": {
      const chargeId = event.data.object.charge;
      if (typeof chargeId !== "string") break;
      const charge = await stripe().charges.retrieve(chargeId);
      if (typeof charge.customer === "string") await revokeLicense(charge.customer);
      break;
    }
  }

  return new Response("ok");
}
