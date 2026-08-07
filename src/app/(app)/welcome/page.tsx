import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { getSession } from "@/server/identity";
import { currentPlan, getEntitlements, isBillingConfigured } from "@/server/billing";
import { scheduling } from "@/server/scheduling";
import { asUserId } from "@/server/shared";

import { googleSignInEnabled } from "../../(auth)/google-enabled";
import { WelcomeClient } from "./welcome-client";

export const metadata: Metadata = { title: "Welcome — kloq" };

/**
 * First-run onboarding (PLAN.app.md § Onboarding): connect a calendar or
 * skip, then pick where new events land. Completion is a preferences row —
 * it follows the account, not the browser.
 */
export default async function WelcomePage() {
  const session = await getSession();
  if (!session) redirect("/sign-in");

  const userId = asUserId(session.user.id);

  const provisioned = await scheduling.ensureUserProvisioned(userId);
  if (!provisioned.ok) throw new Error(provisioned.error.message);

  const preferences = await scheduling.getPreferences(userId);
  if (!preferences.ok) throw new Error(preferences.error.message);
  if (preferences.value.onboardedAt) redirect("/calendar");

  const entitlements = await getEntitlements(userId);
  const showProHint =
    isBillingConfigured() && (await currentPlan(userId)) === "free";

  return (
    <WelcomeClient
      name={session.user.name}
      primaryCalendarId={provisioned.value.calendar.id}
      googleEnabled={googleSignInEnabled()}
      contactsEnabled={entitlements.contacts}
      showProHint={showProHint}
    />
  );
}
