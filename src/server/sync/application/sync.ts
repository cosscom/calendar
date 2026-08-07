import {
  type InstallId,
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
  isSyncable,
  markActive,
  markError,
  markRevoked,
  type AppInstall,
} from "@/server/apps/domain";

import {
  type ConnectionCalendar,
  type ExternalChange,
  type SyncError,
  connectionNotFound,
  providerUnauthorized,
  withInvalidatedSyncToken,
  withSyncToken,
} from "../domain";
import {
  type Access,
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
  readonly connectionId: InstallId;
  readonly status: AppInstall["status"];
  readonly calendars: Array<AppliedCounts & { externalCalendarId: string }>;
}

/**
 * Sync every mirrored calendar of one install: outbound drain first, then
 * inbound delta. The single entry point for the Inngest functions, the
 * webhook path, and the "Sync now" action — all three are thin wrappers.
 */
export async function runConnectionSync(
  sync: SyncPorts,
  scheduling: SchedulingPorts,
  installId: InstallId,
): Promise<Result<ConnectionSyncReport, SyncError>> {
  const install = await sync.installs.findById(installId);
  if (!install) return err(connectionNotFound(installId));
  if (!isSyncable(install)) {
    return ok({ connectionId: installId, status: install.status, calendars: [] });
  }

  const provider = providerFor(sync, install.appId);
  if (!provider) {
    return ok({ connectionId: installId, status: install.status, calendars: [] });
  }

  // Push before pull: our edits reach the provider first, and the delta that
  // follows sees the fresh etags (echo suppression) rather than a conflict.
  const drained = await drainOutbox(sync, scheduling, installId);
  if (!drained.ok) return drained;

  const access = await sync.access.access(install);
  if (access === null) {
    await sync.installs.save(markRevoked(install));
    return err(providerUnauthorized(install.appId));
  }

  const calendars = await sync.calendars.listByInstall(installId);
  const report: ConnectionSyncReport["calendars"] = [];

  for (const cc of calendars) {
    const page = await fetchChanges(sync, provider, access, cc);

    if (!page.ok) {
      if (page.error.type === "ProviderUnauthorized") {
        await sync.installs.save(markRevoked(install));
      } else {
        await sync.installs.save(markError(install, page.error.message));
      }
      return page;
    }

    const counts = await applyExternalChanges(
      sync,
      scheduling,
      {
        ownerId: install.userId,
        calendarId: cc.calendarId,
        provider: install.appId,
      },
      page.value.changes,
    );

    // A full sync (first run, or after a 410) enumerates everything, so any
    // mirrored event it did not mention was deleted remotely.
    if (page.value.wasFullSync) {
      counts.deleted += await reconcileAfterFullSync(
        scheduling,
        cc,
        install.appId,
        page.value.changes,
      );
    }

    await sync.calendars.save(
      withSyncToken(cc, page.value.nextSyncToken, sync.now()),
    );
    report.push({ externalCalendarId: cc.externalCalendarId, ...counts });
  }

  const active = markActive(install);
  if (active !== install) await sync.installs.save(active);

  return ok({ connectionId: installId, status: "active", calendars: report });
}

/** Delta when a cursor exists; falls back to a full sync when it is invalidated. */
async function fetchChanges(
  sync: SyncPorts,
  provider: CalendarProviderPort,
  access: Access,
  cc: ConnectionCalendar,
): Promise<Result<SyncPage & { wasFullSync: boolean }, SyncError>> {
  if (cc.syncToken) {
    const delta = await provider.deltaSync(
      access,
      cc.externalCalendarId,
      cc.syncToken,
    );
    if (delta.ok) return ok({ ...delta.value, wasFullSync: false });
    if (delta.error.type !== "SyncTokenInvalid") return delta;
    await sync.calendars.save(withInvalidatedSyncToken(cc));
  }
  const full = await provider.fullSync(access, cc.externalCalendarId);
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
