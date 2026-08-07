import type { UserId } from "@/server/shared";

import { type Entitlements, type Plan, entitlementsFor } from "../domain";
import type { BillingPorts } from "./ports";

export async function getEntitlements(
  billing: BillingPorts,
  userId: UserId,
): Promise<Entitlements> {
  if (!billing.stripe) {
    return { maxConnections: Number.POSITIVE_INFINITY, contacts: true };
  }

  const subscription = await billing.repo.findSubscription(userId);
  const plan: Plan =
    subscription?.status === "active" ? subscription.plan : "free";
  const floor = await billing.repo.findFloor(userId);
  return entitlementsFor(plan, floor);
}
