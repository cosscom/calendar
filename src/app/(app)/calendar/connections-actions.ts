"use server";

/**
 * Server actions for the Google-connect flow. Same shape as `actions.ts`:
 * resolve the caller, check ownership, call one use case, return a
 * serialisable result. The ownership checks live HERE because the sync use
 * cases are also called by Inngest, which has no caller.
 */

import { after } from "next/server";

import { apps, installApp, removeInstall, requestMeetingLink } from "@/server/apps";
import { currentUser, listProviderAccounts } from "@/server/identity";
import { people } from "@/server/people";
import { asConnectionId, asUserId, type UserId } from "@/server/shared";
import { sync } from "@/server/sync";
import { webhookAddress } from "@/server/sync/inngest/functions";

import type { ActionResult } from "./types";

async function callerId(): Promise<UserId | null> {
  const user = await currentUser();
  return user ? asUserId(user.id) : null;
}

const unauthenticated = <T,>(): ActionResult<T> => ({
  ok: false,
  error: { type: "Unauthenticated", message: "Please sign in again." },
});

const failure = <T,>(error: {
  type: string;
  message: string;
}): ActionResult<T> => ({
  ok: false,
  error: { type: error.type, message: error.message },
});

export interface ConnectionDTO {
  id: string;
  provider: string;
  accountId: string | null;
  accountLabel: string;
  status: string;
  calendars: Array<{
    externalCalendarId: string;
    calendarId: string;
    lastSyncedAt: string | null;
  }>;
}

export interface GoogleAccountDTO {
  id: string;
  label: string;
  connectionId: string | null;
}

/** The caller's linked Google accounts, with their connection if one exists. */
export async function listGoogleAccountsAction(): Promise<
  ActionResult<GoogleAccountDTO[]>
> {
  const caller = await callerId();
  if (!caller) return unauthenticated();

  const accounts = await listProviderAccounts(caller, "google");
  const connections = await sync.listConnections(caller);
  const byAccount = new Map(connections.map((c) => [c.accountId, c.id]));

  return {
    ok: true,
    data: accounts.map((a) => ({
      id: a.id,
      label: a.label,
      connectionId: byAccount.get(a.id) ?? null,
    })),
  };
}

export async function listConnectionsAction(): Promise<
  ActionResult<ConnectionDTO[]>
> {
  const caller = await callerId();
  if (!caller) return unauthenticated();

  const connections = await sync.listConnections(caller);
  const data: ConnectionDTO[] = [];
  for (const c of connections) {
    const calendars = await sync.listConnectionCalendars(c.id);
    data.push({
      id: c.id,
      provider: c.appId,
      accountId: c.accountId,
      accountLabel: c.label,
      status: c.status,
      calendars: calendars.map((cc) => ({
        externalCalendarId: cc.externalCalendarId,
        calendarId: cc.calendarId,
        lastSyncedAt: cc.lastSyncedAt?.toISOString() ?? null,
      })),
    });
  }
  return { ok: true, data };
}

async function ownedAccountId(
  caller: UserId,
  accountId: string,
): Promise<boolean> {
  const accounts = await listProviderAccounts(caller, "google");
  return accounts.some((a) => a.id === accountId);
}

export interface ConnectableCalendarDTO {
  externalId: string;
  name: string;
  isPrimary: boolean;
  mirrored: boolean;
}

export async function listConnectableCalendarsAction(
  accountId: string,
): Promise<ActionResult<ConnectableCalendarDTO[]>> {
  const caller = await callerId();
  if (!caller) return unauthenticated();
  if (!(await ownedAccountId(caller, accountId))) return unauthenticated();

  const result = await sync.listConnectableCalendars(accountId);
  if (!result.ok) return failure(result.error);

  return {
    ok: true,
    data: result.value.map((c) => ({
      externalId: c.externalId,
      name: c.name,
      isPrimary: c.isPrimary,
      mirrored: c.mirrored,
    })),
  };
}

/**
 * Mirror the selected calendars and run the first sync inline, so the events
 * are on the grid when the dialog closes. Watch registration only happens
 * when a public webhook URL exists; local dev relies on the fallback poll.
 *
 * A metered rejection comes back as `error.type === "ConnectionLimitReached"`
 * — the client branches to the upgrade dialog on that tag, not the prose.
 */
export async function connectCalendarsAction(
  accountId: string,
  selections: Array<{ externalId: string; name: string }>,
): Promise<ActionResult<{ connectionId: string }>> {
  const caller = await callerId();
  if (!caller) return unauthenticated();
  if (!(await ownedAccountId(caller, accountId))) return unauthenticated();

  const accounts = await listProviderAccounts(caller, "google");
  const label = accounts.find((a) => a.id === accountId)?.label ?? "google";

  const connected = await sync.connectCalendars({
    userId: caller,
    accountId,
    accountLabel: label,
    selections,
  });
  if (!connected.ok) return failure(connected.error);

  const synced = await sync.runConnectionSync(connected.value.id);
  if (!synced.ok) return failure(synced.error);

  const address = webhookAddress();
  if (address) await sync.ensureWatches(connected.value.id, address);

  after(() => people.syncContacts(connected.value.id));

  return { ok: true, data: { connectionId: connected.value.id } };
}

export async function disconnectConnectionAction(
  connectionId: string,
): Promise<ActionResult<null>> {
  const caller = await callerId();
  if (!caller) return unauthenticated();

  const id = asConnectionId(connectionId);
  const connection = await sync.findConnection(id);
  if (!connection || connection.userId !== caller) return unauthenticated();

  if (connection.credentialId) {
    // apiKey apps have no mirrored calendars; drop the sealed secret too.
    await removeInstall(id);
    return { ok: true, data: null };
  }
  const result = await sync.disconnectConnection(id);
  return result.ok ? { ok: true, data: null } : failure(result.error);
}

export async function installApiKeyAppAction(
  appId: string,
  values: Record<string, string>,
): Promise<ActionResult<{ installId: string }>> {
  const caller = await callerId();
  if (!caller) return unauthenticated();

  const result = await installApp({ userId: caller, appId, payload: values });
  if (!result.ok) return failure(result.error);
  return { ok: true, data: { installId: result.value.id } };
}

export async function createMeetingLinkAction(input: {
  title: string;
  start: string;
  end: string;
}): Promise<ActionResult<{ joinUrl: string }>> {
  const caller = await callerId();
  if (!caller) return unauthenticated();

  const result = await requestMeetingLink(caller, {
    title: input.title,
    startAt: new Date(input.start),
    endAt: new Date(input.end),
  });
  if (!result.ok) return failure(result.error);
  return { ok: true, data: { joinUrl: result.value.joinUrl } };
}

/**
 * Ask Inngest to sync all of the caller's connections (debounced
 * per-connection server-side). The client's freshness loop calls this on
 * focus and on an interval; with no connections it is a no-op.
 */
export async function requestSyncAction(): Promise<void> {
  const caller = await callerId();
  if (!caller) return;
  await sync.requestSync(caller);
}

export async function syncNowAction(
  connectionId: string,
): Promise<ActionResult<null>> {
  const caller = await callerId();
  if (!caller) return unauthenticated();

  const id = asConnectionId(connectionId);
  const connection = await sync.findConnection(id);
  if (!connection || connection.userId !== caller) return unauthenticated();

  const result = await sync.runConnectionSync(id);
  if (result.ok) after(() => people.syncContacts(id));
  return result.ok ? { ok: true, data: null } : failure(result.error);
}

/** Per-install capability opt-in — `enabledKinds` absent means "all". */
export async function setInstallKindsAction(
  connectionId: string,
  enabledKinds: string[],
): Promise<ActionResult<null>> {
  const caller = await callerId();
  if (!caller) return unauthenticated();

  const id = asConnectionId(connectionId);
  const install = await sync.findConnection(id);
  if (!install || install.userId !== caller) return unauthenticated();

  const contactsOn = enabledKinds.includes("contacts");
  // Dropping the cursor on disable makes re-enabling a fresh full sync.
  const { contactsSyncToken, ...rest } = install.settings ?? {};
  await apps.installs.save({
    ...install,
    settings: contactsOn
      ? { ...rest, contactsSyncToken, enabledKinds }
      : { ...rest, enabledKinds },
  });
  if (contactsOn) {
    after(() => people.syncContacts(id));
  } else {
    await people.ports.people.deleteContactProfilesByInstall(id);
  }
  return { ok: true, data: null };
}

export async function subscribeIcsFeedAction(
  url: string,
  name?: string,
): Promise<ActionResult<{ connectionId: string }>> {
  const caller = await callerId();
  if (!caller) return unauthenticated();

  const subscribed = await sync.subscribeIcsFeed({ userId: caller, url, name });
  if (!subscribed.ok) return failure(subscribed.error);

  // First sync inline — and if the feed is unreadable, don't leave a broken
  // subscription behind.
  const synced = await sync.runConnectionSync(subscribed.value.id);
  if (!synced.ok) {
    await sync.disconnectConnection(subscribed.value.id);
    return failure(synced.error);
  }

  return { ok: true, data: { connectionId: subscribed.value.id } };
}
