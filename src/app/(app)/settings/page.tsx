import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { currentPlan, getEntitlements } from "@/server/billing";
import { getSession } from "@/server/identity";
import { getRegistryTokenInfo } from "@/server/registry";
import { scheduling } from "@/server/scheduling";
import { asUserId } from "@/server/shared";
import { sync } from "@/server/sync";

import { APP_CATALOG } from "@/server/apps";

import { googleSignInEnabled } from "../../(auth)/google-enabled";
import { SettingsClient } from "./settings-client";

export const metadata: Metadata = { title: "Settings — kloq" };

export default async function SettingsPage() {
  const session = await getSession();
  if (!session) redirect("/sign-in");

  const userId = asUserId(session.user.id);

  const provisioned = await scheduling.ensureUserProvisioned(userId);
  if (!provisioned.ok) throw new Error(provisioned.error.message);

  const [calendars, preferences, connections, entitlements, plan, tokenInfo] =
    await Promise.all([
      scheduling.listCalendars(userId),
      scheduling.getPreferences(userId),
      sync.listConnections(userId),
      getEntitlements(userId),
      currentPlan(userId),
      getRegistryTokenInfo(userId),
    ]);
  if (!calendars.ok) throw new Error(calendars.error.message);
  if (!preferences.ok) throw new Error(preferences.error.message);

  const connectionGroups = await Promise.all(
    connections.map(async (c) => ({
      id: c.id as string,
      provider: c.appId,
      accountId: c.accountId,
      accountLabel: c.label,
      status: c.status,
      enabledKinds: c.settings?.enabledKinds ? [...c.settings.enabledKinds] : null,
      calendars: (await sync.listConnectionCalendars(c.id)).map((cc) => ({
        externalCalendarId: cc.externalCalendarId,
        calendarId: cc.calendarId as string,
        lastSyncedAt: cc.lastSyncedAt?.toISOString() ?? null,
      })),
    })),
  );

  return (
    <SettingsClient
      user={{ name: session.user.name, email: session.user.email }}
      calendars={calendars.value.map((c) => ({
        id: c.id as string,
        name: c.name,
        color: c.color,
        kind: c.kind,
        isPrimary: c.isPrimary,
      }))}
      defaultCalendarId={
        preferences.value.defaultCalendarId ?? provisioned.value.calendar.id
      }
      preferences={{
        weekStartsOn: preferences.value.weekStartsOn,
        showWeekends: preferences.value.showWeekends,
        showDeclinedEvents: preferences.value.showDeclinedEvents,
        keymap: { ...preferences.value.keymap },
      }}
      connections={connectionGroups}
      catalog={APP_CATALOG.map((app) => ({
        id: app.id,
        name: app.name,
        description: app.description,
        kinds: [...app.kinds],
        auth: app.auth.kind,
        authHelp: app.auth.kind === "apiKey" ? app.auth.help : null,
        authFields:
          app.auth.kind === "apiKey"
            ? app.auth.fields.map((f) => ({ ...f }))
            : null,
        metered: app.metered,
      }))}
      googleEnabled={googleSignInEnabled()}
      maxConnections={
        Number.isFinite(entitlements.maxConnections)
          ? entitlements.maxConnections
          : null
      }
      registry={{
        isPro: plan !== "free",
        token: tokenInfo
          ? {
              createdAt: tokenInfo.createdAt.toISOString(),
              lastUsedAt: tokenInfo.lastUsedAt?.toISOString() ?? null,
            }
          : null,
      }}
    />
  );
}
