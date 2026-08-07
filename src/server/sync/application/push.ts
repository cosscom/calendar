import {
  type ConnectionId,
  type Result,
  asEventId,
  err,
  ok,
} from "@/server/shared";
import type { Event } from "@/server/scheduling/domain";
import {
  type SchedulingPorts,
  adoptExternalIdentity,
} from "@/server/scheduling/application";

import {
  type PushPayload,
  type SyncError,
  connectionNotFound,
  isSyncable,
  markRevoked,
  providerUnauthorized,
} from "../domain";
import {
  type CalendarProviderPort,
  type OutboxEntry,
  type SyncPorts,
  providerFor,
} from "./ports";

const MAX_ATTEMPTS = 5;

export interface PushReport {
  pushed: number;
  deleted: number;
  dropped: number;
  failed: number;
}

/**
 * Push pending local changes for one connection. The operation is derived
 * from the event's CURRENT state — tombstoned → delete, no external identity
 * → create (adopting the provider's id on ack), else patch — so a burst of
 * edits collapses into one push. Runs before inbound sync under the same
 * per-connection concurrency key, so the two directions never interleave.
 */
export async function drainOutbox(
  sync: SyncPorts,
  scheduling: SchedulingPorts,
  connectionId: ConnectionId,
): Promise<Result<PushReport, SyncError>> {
  const connection = await sync.connections.findById(connectionId);
  if (!connection) return err(connectionNotFound(connectionId));
  if (!isSyncable(connection)) {
    return ok({ pushed: 0, deleted: 0, dropped: 0, failed: 0 });
  }

  const entries = await sync.outbox.listAll();
  if (entries.length === 0) {
    return ok({ pushed: 0, deleted: 0, dropped: 0, failed: 0 });
  }

  const provider = providerFor(sync, connection.provider);
  if (!provider) {
    return ok({ pushed: 0, deleted: 0, dropped: 0, failed: 0 });
  }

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

  const report: PushReport = { pushed: 0, deleted: 0, dropped: 0, failed: 0 };

  for (const entry of entries) {
    // Out of retry budget: leave the row as the "sync failed" record; a
    // fresh edit re-enqueues with attempts reset.
    if (entry.attempts >= MAX_ATTEMPTS) continue;

    const outcome = await pushOne(
      sync,
      scheduling,
      provider,
      connectionId,
      accessToken,
      entry,
    );
    if (outcome === "unauthorized") {
      await sync.connections.save(markRevoked(connection));
      return err(providerUnauthorized(connection.provider));
    }
    report[outcome]++;
  }

  return ok(report);
}

type PushOutcome = keyof PushReport | "unauthorized";

async function pushOne(
  sync: SyncPorts,
  scheduling: SchedulingPorts,
  provider: CalendarProviderPort,
  connectionId: ConnectionId,
  accessToken: string,
  entry: OutboxEntry,
): Promise<PushOutcome> {
  const eventId = asEventId(entry.eventId);

  // Orphaned rows (event cascade-deleted with its calendar) just drop.
  const found = await scheduling.events.findAnyById(eventId);
  if (!found) {
    await sync.outbox.delete(entry.id);
    return "dropped";
  }

  const cc = await sync.connections.findCalendarByCalendarId(
    found.event.calendarId,
  );
  if (!cc) {
    // The calendar is no longer mirrored; nothing upstream to tell. A
    // tombstoned row can now be finished locally.
    if (found.deleted) await scheduling.events.delete(eventId);
    await sync.outbox.delete(entry.id);
    return "dropped";
  }
  // Another connection's row — its own drain will take it.
  if (cc.connectionId !== connectionId) return "dropped";

  // A read-only source (an ICS feed) has nowhere to push. The row is
  // dropped; the next inbound sync restores the provider's truth locally.
  if (!provider.supportsPush) {
    if (found.deleted) await scheduling.events.delete(eventId);
    await sync.outbox.delete(entry.id);
    return "dropped";
  }

  const synced = found.event.origin.type === "synced" ? found.event.origin : null;

  if (found.deleted) {
    if (synced) {
      const result = await provider.deleteEvent(
        accessToken,
        cc.externalCalendarId,
        synced.externalId,
      );
      const failure = classifyFailure(result);
      if (failure) return recordFailure(sync, entry, failure);
    }
    await scheduling.events.delete(eventId);
    await sync.outbox.delete(entry.id);
    return "deleted";
  }

  if (!synced) {
    const result = await provider.createEvent(
      accessToken,
      cc.externalCalendarId,
      payloadOf(found.event),
    );
    if (!result.ok) {
      const failure = classifyFailure(result);
      if (failure) return recordFailure(sync, entry, failure);
    } else {
      await adoptExternalIdentity(scheduling, eventId, {
        provider: provider.provider,
        externalId: result.value.externalId,
        etag: result.value.etag,
      });
    }
    await sync.outbox.delete(entry.id);
    return "pushed";
  }

  const result = await provider.patchEvent(
    accessToken,
    cc.externalCalendarId,
    synced.externalId,
    payloadOf(found.event),
  );
  if (!result.ok) {
    const failure = classifyFailure(result);
    if (failure) return recordFailure(sync, entry, failure);
  } else {
    // The fresh etag is the echo suppressor for the delta that replays this.
    await adoptExternalIdentity(scheduling, eventId, {
      provider: synced.provider,
      externalId: synced.externalId,
      etag: result.value.etag,
    });
  }
  await sync.outbox.delete(entry.id);
  return "pushed";
}

function payloadOf(event: Event): PushPayload {
  return {
    title: event.title,
    description: event.description ?? null,
    location: event.extras?.location ?? null,
    when: event.allDay
      ? { allDay: true, start: event.start, end: event.end }
      : { allDay: false, start: event.start, end: event.end },
  };
}

/** Null means "treat as success"; otherwise the error to record. */
function classifyFailure(
  result: Result<unknown, SyncError>,
): SyncError | null {
  return result.ok ? null : result.error;
}

/**
 * The row stays queued with attempts/lastError and is retried by later
 * drains until the budget runs out (the drain skips rows past it); a fresh
 * edit re-enqueues and resets the counter.
 */
async function recordFailure(
  sync: SyncPorts,
  entry: OutboxEntry,
  error: SyncError,
): Promise<PushOutcome> {
  if (error.type === "ProviderUnauthorized") return "unauthorized";
  await sync.outbox.recordFailure(entry.id, error.message);
  return "failed";
}
