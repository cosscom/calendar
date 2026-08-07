/** Billing's Inngest functions, registered by the serve route. */

import { eventType, staticSchema } from "inngest";

// Pragmatic cross-context import: the app runs one Inngest client, owned by sync for now.
import { inngest } from "@/server/sync/inngest/client";

import { billing } from "./index";

export const stripeEventReceived = eventType("billing/stripe.event", {
  schema: staticSchema<{
    id: string;
    type: string;
    payload: Record<string, unknown>;
  }>(),
});

export const applyStripeEvent = inngest.createFunction(
  {
    id: "apply-stripe-event",
    triggers: [stripeEventReceived],
    concurrency: { key: "event.data.id", limit: 1 },
    retries: 3,
  },
  async ({ event }) => {
    const result = await billing.applyStripeEvent(event.data);
    if (!result.ok) return { error: result.error };
    return result.value;
  },
);

export const billingFunctions = [applyStripeEvent];
