import {
  type ConnectionId,
  type Result,
  type UserId,
  err,
  ok,
} from "@/server/shared";
import {
  type SchedulingPorts,
  applyExternalDelete,
  applyExternalUpsert,
} from "@/server/scheduling/application";

import {
  type CalendarConnection,
  type ConnectionCalendar,
  type ExternalChange,
  type SyncError,
  connectionNotFound,
  isSyncable,
  markActive,
  markError,
  markRevoked,
  providerUnauthorized,
  withInvalidatedSyncToken,
  withSyncToken,
} from "../domain";
import {
  type CalendarProviderPort,
  type SyncPage,
  type SyncPorts,
  providerFor,
} from "./ports";
import { drainOutbox } from "./push";

export interface AppliedCounts {
  upserted: number;
  deleted: number;
  skipped: number;
}

export async function applyExternalChanges(
  sync: SyncPorts,
  scheduling: SchedulingPorts,
  target: {
    readonly ownerId: UserId;
    readonly calendarId: ConnectionCalendar["calendarId"];
    readonly provider: string;
  },
  changes: readonly ExternalChange[],
): Promise<AppliedCounts> {
  const counts: AppliedCounts = { upserted: 0, deleted: 0, skipped: 0 };

  for (const change of changes) {
    if (change.kind === "delete") {
      // Provider delete vs pending local edit: the provider wins (LWW,
      // provider wins ties) — cancel the push so it can't resurrect.
      const existing = await scheduling.events.findByOrigin(
        target.provider,
        change.externalId,
      );
      if (existing) await sync.outbox.deleteByEventId(existing.id);

      const result = await applyExternalDelete(
        scheduling,
        target.provider,
        change.externalId,
      );
      // Deleting something we never mirrored is a no-op, not a failure.
      if (result.ok) counts.deleted++;
      else counts.skipped++;
      continue;
    }

    // LWW against a pending local edit: whoever wrote LAST wins, provider
    // winning ties. A provider win cancels the pending push.
    const existing = await scheduling.events.findByOrigin(
      target.provider,
      change.event.externalId,
    );
    if (existing && (await sync.outbox.hasEvent(existing.id))) {
      const localStamp = await scheduling.events.getUpdatedAt(existing.id);
      const remoteStamp = change.event.updatedAt
        ? new Date(change.event.updatedAt)
        : null;
      const providerWins =
        remoteStamp !== null &&
        (localStamp === null || remoteStamp.getTime() >= localStamp.getTime());
      if (!providerWins) {
        counts.skipped++;
        continue;
      }
      await sync.outbox.deleteByEventId(existing.id);
    }

    const result = await applyExternalUpsert(scheduling, {
      ownerId: target.ownerId,
      calendarId: target.calendarId,
      provider: target.provider,
      externalId: change.event.externalId,
      etag: change.event.etag,
      title: change.event.title,
      description: change.event.description,
      location: change.event.location,
      when: change.event.when,
    });
    if (result.ok) counts.upserted++;
    else counts.skipped++;
  }

  return counts;
}

export interface ConnectionSyncReport {
  readonly connectionId: ConnectionId;
  readonly status: CalendarConnection["status"];
  readonly calendars: Array<AppliedCounts & { externalCalendarId: string }>;
}

/**
 * Sync every mirrored calendar of one connection: outbound drain first, then
 * inbound delta. The single entry point for the Inngest functions, the
 * webhook path, and the "Sync now" action — all three are thin wrappers.
 */
export async function runConnectionSync(
  sync: SyncPorts,
  scheduling: SchedulingPorts,
  connectionId: ConnectionId,
): Promise<Result<ConnectionSyncReport, SyncError>> {
  const connection = await sync.connections.findById(connectionId);
  if (!connection) return err(connectionNotFound(connectionId));
  if (!isSyncable(connection)) {
    return ok({ connectionId, status: connection.status, calendars: [] });
  }

  const provider = providerFor(sync, connection.provider);
  if (!provider) {
    return ok({ connectionId, status: connection.status, calendars: [] });
  }

  // Push before pull: our edits reach the provider first, and the delta that
  // follows sees the fresh etags (echo suppression) rather than a conflict.
  const drained = await drainOutbox(sync, scheduling, connectionId);
  if (!drained.ok) return drained;

  let accessToken = "";
  if (provider.requiresAuth) {
    const token = await sync.accessTokens.getAccessToken({
      provider: connection.provider,
      accountId: connection.accountId ?? "",
    });
    if (token === null) {
      await sync.connections.save(markRevoked(connection));
      return err(providerUnauthorized(connection.provider));
    }
    accessToken = token;
  }

  const calendars = await sync.connections.listCalendars(connectionId);
  const report: ConnectionSyncReport["calendars"] = [];

  for (const cc of calendars) {
    const page = await fetchChanges(sync, provider, accessToken, cc);

    if (!page.ok) {
      if (page.error.type === "ProviderUnauthorized") {
        await sync.connections.save(markRevoked(connection));
      } else {
        await sync.connections.save(
          markError(connection, page.error.message),
        );
      }
      return page;
    }

    const counts = await applyExternalChanges(
      sync,
      scheduling,
      {
        ownerId: connection.userId,
        calendarId: cc.calendarId,
        provider: connection.provider,
      },
      page.value.changes,
    );

    // A full sync (first run, or after a 410) enumerates everything, so any
    // mirrored event it did not mention was deleted remotely.
    if (page.value.wasFullSync) {
      counts.deleted += await reconcileAfterFullSync(
        scheduling,
        cc,
        connection.provider,
        page.value.changes,
      );
    }

    await sync.connections.saveCalendar(
      withSyncToken(cc, page.value.nextSyncToken, sync.now()),
    );
    report.push({ externalCalendarId: cc.externalCalendarId, ...counts });
  }

  const active = markActive(connection);
  if (active !== connection) await sync.connections.save(active);

  return ok({ connectionId, status: "active", calendars: report });
}

/** Delta when a cursor exists; falls back to a full sync when it is invalidated. */
async function fetchChanges(
  sync: SyncPorts,
  provider: CalendarProviderPort,
  accessToken: string,
  cc: ConnectionCalendar,
): Promise<Result<SyncPage & { wasFullSync: boolean }, SyncError>> {
  if (cc.syncToken) {
    const delta = await provider.deltaSync(
      accessToken,
      cc.externalCalendarId,
      cc.syncToken,
    );
    if (delta.ok) return ok({ ...delta.value, wasFullSync: false });
    if (delta.error.type !== "SyncTokenInvalid") return delta;
    await sync.connections.saveCalendar(withInvalidatedSyncToken(cc));
  }
  const full = await provider.fullSync(accessToken, cc.externalCalendarId);
  return full.ok ? ok({ ...full.value, wasFullSync: true }) : full;
}

async function reconcileAfterFullSync(
  scheduling: SchedulingPorts,
  cc: ConnectionCalendar,
  provider: string,
  changes: readonly ExternalChange[],
): Promise<number> {
  const seen = new Set<string>();
  for (const change of changes) {
    seen.add(change.kind === "upsert" ? change.event.externalId : change.externalId);
  }

  let deleted = 0;
  for (const event of await scheduling.events.listByCalendar(cc.calendarId)) {
    if (event.origin.type !== "synced") continue;
    if (seen.has(event.origin.externalId)) continue;
    await scheduling.events.delete(event.id);
    deleted++;
  }
  return deleted;
}
