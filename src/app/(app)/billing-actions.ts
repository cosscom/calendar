"use server";

/**
 * Server actions for billing. Same shape as the calendar actions: resolve the
 * caller, call one use case, return a serialisable result.
 */

import { billing, getEntitlements, type PaidPlan } from "@/server/billing";
import { currentUser } from "@/server/identity";
import { asUserId } from "@/server/shared";

import type { ActionResult } from "./calendar/types";

const PAID_PLANS: readonly PaidPlan[] = ["monthly", "annual", "lifetime"];

const unauthenticated = <T,>(): ActionResult<T> => ({
  ok: false,
  error: { type: "Unauthenticated", message: "Please sign in again." },
});

export async function startCheckoutAction(
  plan: string,
): Promise<ActionResult<{ url: string }>> {
  const user = await currentUser();
  if (!user) return unauthenticated();
  if (!PAID_PLANS.includes(plan as PaidPlan)) {
    return {
      ok: false,
      error: { type: "UnknownPlan", message: "That plan doesn't exist." },
    };
  }

  const result = await billing.startCheckout({
    userId: asUserId(user.id),
    email: user.email ?? null,
    plan: plan as PaidPlan,
  });
  return result.ok
    ? { ok: true, data: { url: result.value.url } }
    : {
        ok: false,
        error: { type: result.error.type, message: result.error.message },
      };
}

export async function getEntitlementsAction(): Promise<
  ActionResult<{ maxConnections: number | null; contacts: boolean }>
> {
  const user = await currentUser();
  if (!user) return unauthenticated();

  const entitlements = await getEntitlements(asUserId(user.id));
  return {
    ok: true,
    data: {
      // `Infinity` doesn't survive serialisation; `null` means unlimited.
      maxConnections: Number.isFinite(entitlements.maxConnections)
        ? entitlements.maxConnections
        : null,
      contacts: entitlements.contacts,
    },
  };
}

export async function openPortalAction(): Promise<ActionResult<{ url: string }>> {
  const user = await currentUser();
  if (!user) return unauthenticated();

  const result = await billing.openPortal({
    userId: asUserId(user.id),
    email: user.email ?? null,
  });
  return result.ok
    ? { ok: true, data: { url: result.value.url } }
    : {
        ok: false,
        error: { type: result.error.type, message: result.error.message },
      };
}
