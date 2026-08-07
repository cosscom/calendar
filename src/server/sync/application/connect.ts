import {
  type InstallId,
  type Result,
  type UserId,
  asInstallId,
  asUserId,
  err,
  ok,
} from "@/server/shared";
import {
  CALENDAR_COLORS,
  type CalendarColor,
} from "@/server/scheduling/domain";
import {
  type SchedulingPorts,
  createMirroredCalendar,
  deleteMirroredCalendar,
} from "@/server/scheduling/application";
import { type AppInstall } from "@/server/apps/domain";

import {
  type ConnectionCalendar,
  type ExternalCalendar,
  type SyncError,
  connectionLimitReached,
  connectionNotFound,
  normalizeFeedUrl,
  providerUnauthorized,
  providerUnavailable,
} from "../domain";
import { type SyncPorts, providerFor } from "./ports";

/** The picker's rows: the provider's calendars, flagged if already mirrored. */
export async function listConnectableCalendars(
  sync: SyncPorts,
  accountId: string,
  appId = "google",
): Promise<Result<Array<ExternalCalendar & { mirrored: boolean }>, SyncError>> {
  const provider = providerFor(sync, appId);
  if (!provider) return err(providerUnauthorized(appId));

  const existing = await sync.installs.findByAccountId(accountId);
  // Pre-install the picker still needs credentials — resolve access through
  // a not-yet-saved install shape pointing at the freshly linked account.
  const access = await sync.access.access(
    existing ?? probeInstall(appId, accountId),
  );
  if (access === null) return err(providerUnauthorized(appId));

  const external = await provider.listCalendars(access);
  if (!external.ok) return external;

  const mirrored = new Set(
    existing
      ? (await sync.calendars.listByInstall(existing.id)).map(
          (c) => c.externalCalendarId,
        )
      : [],
  );

  return ok(
    external.value.map((c) => ({ ...c, mirrored: mirrored.has(c.externalId) })),
  );
}

function probeInstall(appId: string, accountId: string): AppInstall {
  return {
    id: asInstallId("probe"),
    userId: asUserId("probe"),
    appId,
    accountId,
    credentialId: null,
    label: "",
    status: "active",
    lastError: null,
    settings: null,
  };
}

export interface ConnectInput {
  readonly userId: UserId;
  readonly accountId: string;
  readonly accountLabel: string;
  readonly provider?: string;
  readonly selections: ReadonlyArray<{
    readonly externalId: string;
    readonly name: string;
  }>;
}

/**
 * Create (or update) the install for one provider account and mirror the
 * selected calendars. Idempotent per external calendar: re-selecting an
 * already-mirrored one leaves it alone; deselected ones are unmirrored and
 * their events removed with the calendar.
 */
export async function connectCalendars(
  sync: SyncPorts,
  scheduling: SchedulingPorts,
  input: ConnectInput,
): Promise<Result<AppInstall, SyncError>> {
  const existing = await sync.installs.findByAccountId(input.accountId);

  // The meter gates new accounts only — reconnects and re-selection are
  // repair, not expansion, and are exempt by construction.
  if (existing === null) {
    const limit = await sync.entitlements.maxConnections(input.userId);
    const current = await sync.installs.countActiveMetered(input.userId);
    if (current >= limit) return err(connectionLimitReached(limit));
  }

  const install: AppInstall = existing
    ? { ...existing, status: "active", lastError: null }
    : {
        id: asInstallId(sync.newId()),
        userId: input.userId,
        appId: input.provider ?? "google",
        accountId: input.accountId,
        credentialId: null,
        label: input.accountLabel,
        status: "active",
        lastError: null,
        settings: null,
      };
  await sync.installs.save(install);

  const current = await sync.calendars.listByInstall(install.id);
  const byExternalId = new Map(current.map((c) => [c.externalCalendarId, c]));
  const selectedIds = new Set(input.selections.map((s) => s.externalId));

  for (const cc of current) {
    if (selectedIds.has(cc.externalCalendarId)) continue;
    await deleteMirroredCalendar(scheduling, cc.calendarId);
    await sync.calendars.delete(cc.id);
  }

  let colorIndex = current.length;
  for (const selection of input.selections) {
    if (byExternalId.has(selection.externalId)) continue;

    const color: CalendarColor =
      CALENDAR_COLORS[colorIndex++ % CALENDAR_COLORS.length];
    const calendar = await createMirroredCalendar(scheduling, {
      ownerId: input.userId,
      name: selection.name,
      color,
    });
    if (!calendar.ok) continue;

    const cc: ConnectionCalendar = {
      id: sync.newId(),
      installId: install.id,
      externalCalendarId: selection.externalId,
      calendarId: calendar.value.id,
      syncToken: null,
      watchChannelId: null,
      watchResourceId: null,
      watchExpiresAt: null,
      watchToken: null,
      lastSyncedAt: null,
    };
    await sync.calendars.save(cc);
  }

  return ok(install);
}

/** Remove the install, its mirrors, and their events. Watches stopped best-effort. */
export async function disconnectConnection(
  sync: SyncPorts,
  scheduling: SchedulingPorts,
  installId: InstallId,
): Promise<Result<null, SyncError>> {
  const install = await sync.installs.findById(installId);
  if (!install) return err(connectionNotFound(installId));

  const calendars = await sync.calendars.listByInstall(installId);
  const provider = providerFor(sync, install.appId);
  const access = provider ? await sync.access.access(install) : null;

  for (const cc of calendars) {
    if (provider && access && cc.watchChannelId && cc.watchResourceId) {
      await provider.unwatch(access, cc.watchChannelId, cc.watchResourceId);
    }
    await deleteMirroredCalendar(scheduling, cc.calendarId);
    await sync.calendars.delete(cc.id);
  }

  await sync.installs.delete(installId);
  return ok(null);
}

export interface SubscribeFeedInput {
  readonly userId: UserId;
  readonly url: string;
  readonly name?: string;
}

/**
 * Subscribe to a public ICS feed: one `ics` install per feed, with the feed
 * URL as the mirrored calendar's external id. Re-subscribing to the same
 * URL returns the existing install. Unmetered by catalog.
 */
export async function subscribeIcsFeed(
  sync: SyncPorts,
  scheduling: SchedulingPorts,
  input: SubscribeFeedInput,
): Promise<Result<AppInstall, SyncError>> {
  const url = normalizeFeedUrl(input.url);
  if (!url) {
    return err(
      providerUnavailable(
        "ics",
        "that doesn't look like an https:// or webcal:// calendar URL",
      ),
    );
  }

  const existing = await sync.installs.listByUser(input.userId);
  for (const install of existing.filter((i) => i.appId === "ics")) {
    const calendars = await sync.calendars.listByInstall(install.id);
    if (calendars.some((cc) => cc.externalCalendarId === url)) {
      return ok(install);
    }
  }

  const label = input.name?.trim() || new URL(url).hostname;
  const install: AppInstall = {
    id: asInstallId(sync.newId()),
    userId: input.userId,
    appId: "ics",
    accountId: null,
    credentialId: null,
    label,
    status: "active",
    lastError: null,
    settings: null,
  };
  await sync.installs.save(install);

  const color: CalendarColor =
    CALENDAR_COLORS[existing.length % CALENDAR_COLORS.length];
  const calendar = await createMirroredCalendar(scheduling, {
    ownerId: input.userId,
    name: label,
    color,
  });
  if (!calendar.ok) {
    await sync.installs.delete(install.id);
    return err(providerUnavailable("ics", "could not create the calendar"));
  }

  await sync.calendars.save({
    id: sync.newId(),
    installId: install.id,
    externalCalendarId: url,
    calendarId: calendar.value.id,
    syncToken: null,
    watchChannelId: null,
    watchResourceId: null,
    watchExpiresAt: null,
    watchToken: null,
    lastSyncedAt: null,
  });

  return ok(install);
}
