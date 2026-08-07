import { describe, expect, it } from "vitest";

import { asUserId, unwrap } from "../../shared";
import { FREE_MAX_CONNECTIONS, PRO_MAX_CONNECTIONS } from "../domain";
import { type StripeEventInput, applyStripeEvent } from "./apply-event";
import { getEntitlements } from "./entitlements";
import { makeFakeBillingPorts } from "./testing/fakes";

const USER = asUserId("user_1");

function subscriptionEvent(
  overrides: {
    id?: string;
    type?: string;
    status?: string;
    priceId?: string;
    periodEnd?: number;
  } = {},
): StripeEventInput {
  return {
    id: overrides.id ?? "evt_1",
    type: overrides.type ?? "customer.subscription.created",
    payload: {
      id: "sub_1",
      customer: "cus_1",
      status: overrides.status ?? "active",
      items: {
        data: [
          {
            price: { id: overrides.priceId ?? "price_monthly" },
            current_period_end: overrides.periodEnd ?? 1_790_000_000,
          },
        ],
      },
    },
  };
}

function seed() {
  const ports = makeFakeBillingPorts();
  ports.repo.customers.set(USER, "cus_1");
  return ports;
}

describe("applyStripeEvent", () => {
  it("a subscription.created flips entitlements to pro", async () => {
    const ports = seed();
    const result = unwrap(await applyStripeEvent(ports, subscriptionEvent()));

    expect(result.applied).toBe(true);
    expect(ports.repo.subscriptions.get(USER)).toMatchObject({
      plan: "monthly",
      status: "active",
      stripeSubscriptionId: "sub_1",
    });
    expect((await getEntitlements(ports, USER)).maxConnections).toBe(
      PRO_MAX_CONNECTIONS,
    );
  });

  it("the same event id twice makes one write", async () => {
    const ports = seed();
    unwrap(await applyStripeEvent(ports, subscriptionEvent()));
    const again = unwrap(await applyStripeEvent(ports, subscriptionEvent()));

    expect(again.applied).toBe(false);
    expect(ports.repo.saves).toBe(1);
  });

  it("a lapse raises the floor to the connections in use", async () => {
    const ports = seed();
    unwrap(await applyStripeEvent(ports, subscriptionEvent()));
    ports.connectionCounts.count = 3;

    unwrap(
      await applyStripeEvent(
        ports,
        subscriptionEvent({ id: "evt_2", type: "customer.subscription.deleted" }),
      ),
    );

    expect(ports.repo.floors.get(USER)).toBe(3);
    expect(ports.repo.subscriptions.get(USER)?.status).toBe("canceled");
    const entitlements = await getEntitlements(ports, USER);
    expect(entitlements).toEqual({ maxConnections: 3, contacts: false });
  });

  it("past_due is a lapse too", async () => {
    const ports = seed();
    unwrap(await applyStripeEvent(ports, subscriptionEvent()));
    ports.connectionCounts.count = 2;

    unwrap(
      await applyStripeEvent(
        ports,
        subscriptionEvent({
          id: "evt_2",
          type: "customer.subscription.updated",
          status: "past_due",
        }),
      ),
    );

    expect(ports.repo.floors.get(USER)).toBe(2);
  });

  it("a lapse with nothing connected leaves no floor", async () => {
    const ports = seed();
    unwrap(await applyStripeEvent(ports, subscriptionEvent()));
    unwrap(
      await applyStripeEvent(
        ports,
        subscriptionEvent({ id: "evt_2", type: "customer.subscription.deleted" }),
      ),
    );

    expect(ports.repo.floors.has(USER)).toBe(false);
    expect((await getEntitlements(ports, USER)).maxConnections).toBe(
      FREE_MAX_CONNECTIONS,
    );
  });

  it("a repeated lapse does not raise the floor again", async () => {
    const ports = seed();
    unwrap(await applyStripeEvent(ports, subscriptionEvent()));
    ports.connectionCounts.count = 3;
    unwrap(
      await applyStripeEvent(
        ports,
        subscriptionEvent({ id: "evt_2", type: "customer.subscription.deleted" }),
      ),
    );
    ports.connectionCounts.count = 5;
    unwrap(
      await applyStripeEvent(
        ports,
        subscriptionEvent({
          id: "evt_3",
          type: "customer.subscription.updated",
          status: "canceled",
        }),
      ),
    );

    expect(ports.repo.floors.get(USER)).toBe(3);
  });

  it("a lifetime checkout upserts the lifetime plan", async () => {
    const ports = seed();
    const result = unwrap(
      await applyStripeEvent(ports, {
        id: "evt_1",
        type: "checkout.session.completed",
        payload: {
          mode: "payment",
          customer: "cus_1",
          client_reference_id: USER,
        },
      }),
    );

    expect(result.applied).toBe(true);
    expect(ports.repo.subscriptions.get(USER)).toMatchObject({
      plan: "lifetime",
      status: "active",
      stripeSubscriptionId: null,
      currentPeriodEnd: null,
    });
  });

  it("a subscription-mode checkout.session.completed is a no-op", async () => {
    const ports = seed();
    const result = unwrap(
      await applyStripeEvent(ports, {
        id: "evt_1",
        type: "checkout.session.completed",
        payload: { mode: "subscription", customer: "cus_1" },
      }),
    );

    expect(result.applied).toBe(false);
    expect(ports.repo.subscriptions.size).toBe(0);
  });

  it("subscription events never touch a lifetime plan", async () => {
    const ports = seed();
    unwrap(
      await applyStripeEvent(ports, {
        id: "evt_1",
        type: "checkout.session.completed",
        payload: { mode: "payment", client_reference_id: USER },
      }),
    );
    unwrap(
      await applyStripeEvent(
        ports,
        subscriptionEvent({ id: "evt_2", type: "customer.subscription.deleted" }),
      ),
    );

    expect(ports.repo.subscriptions.get(USER)?.plan).toBe("lifetime");
    expect(ports.repo.subscriptions.get(USER)?.status).toBe("active");
  });

  it("an unknown customer is skipped but still recorded", async () => {
    const ports = makeFakeBillingPorts();
    const result = unwrap(await applyStripeEvent(ports, subscriptionEvent()));

    expect(result.applied).toBe(false);
    expect(ports.repo.processedEvents.has("evt_1")).toBe(true);
  });

  it("unrelated event types are recorded and ignored", async () => {
    const ports = seed();
    const result = unwrap(
      await applyStripeEvent(ports, {
        id: "evt_1",
        type: "invoice.paid",
        payload: {},
      }),
    );

    expect(result.applied).toBe(false);
    expect(ports.repo.processedEvents.has("evt_1")).toBe(true);
  });

  it("errors when billing is not configured", async () => {
    const ports = makeFakeBillingPorts({ stripe: null });
    const result = await applyStripeEvent(ports, subscriptionEvent());

    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.type).toBe("BillingNotConfigured");
  });

  it("no stripe env means unmetered entitlements", async () => {
    const ports = makeFakeBillingPorts({ stripe: null });
    expect(await getEntitlements(ports, USER)).toEqual({
      maxConnections: Number.POSITIVE_INFINITY,
      contacts: true,
    });
  });
});
