import { describe, expect, it } from "vitest";

import {
  type FakePorts,
  makeFakePorts,
} from "../../scheduling/application/testing/fakes";
import { makeEvent, makeMirroredCalendar } from "../../scheduling/domain";
import {
  asCalendarId,
  asConnectionId,
  asEventId,
  asUserId,
  ok,
  unwrap,
} from "../../shared";
import type { ConnectionCalendar, ExternalChange } from "../domain";
import { drainOutbox } from "./push";
import { runConnectionSync } from "./sync";
import { makeFakeSyncPorts, type FakeSyncPorts } from "./testing/fakes";

const OWNER = asUserId("user_1");
const CONNECTION_ID = asConnectionId("conn_1");
const MIRROR = asCalendarId("cal_m1");

function seed(): { sync: FakeSyncPorts; scheduling: FakePorts } {
  const sync = makeFakeSyncPorts();
  const scheduling = makeFakePorts();

  sync.access.tokens.set("acct_1", "token-1");
  sync.installs.installs.set(CONNECTION_ID, {
    id: CONNECTION_ID,
    userId: OWNER,
    appId: "google",
    accountId: "acct_1",
    label: "sean@example.com",
    credentialId: null,
    settings: null,
    status: "active",
    lastError: null,
  });
  scheduling.calendars.rows.set(
    MIRROR,
    unwrap(
      makeMirroredCalendar({
        id: MIRROR,
        ownerId: OWNER,
        name: "Work",
        color: "violet",
      }),
    ),
  );
  const cc: ConnectionCalendar = {
    id: "cc_1",
    installId: CONNECTION_ID,
    externalCalendarId: "work@google",
    calendarId: MIRROR,
    syncToken: "st-0",
    watchChannelId: null,
    watchResourceId: null,
    watchExpiresAt: null,
    watchToken: null,
    lastSyncedAt: null,
  };
  sync.calendars.calendars.set(cc.id, cc);
  return { sync, scheduling };
}

function localEvent(scheduling: FakePorts, id = "ev_1") {
  const event = unwrap(
    makeEvent({
      id: asEventId(id),
      calendarId: MIRROR,
      ownerId: OWNER,
      title: "Locally made",
      when: {
        allDay: false,
        start: "2026-08-07T09:00:00+01:00",
        end: "2026-08-07T10:00:00+01:00",
      },
    }),
  );
  scheduling.events.rows.set(event.id, event);
  return event;
}

function syncedEvent(scheduling: FakePorts, id = "ev_1", externalId = "g1") {
  const event = unwrap(
    makeEvent({
      id: asEventId(id),
      calendarId: MIRROR,
      ownerId: OWNER,
      title: "Mirrored",
      when: {
        allDay: false,
        start: "2026-08-07T09:00:00Z",
        end: "2026-08-07T10:00:00Z",
      },
      origin: { type: "synced", provider: "google", externalId, etag: "e0" },
    }),
  );
  scheduling.events.rows.set(event.id, event);
  return event;
}

describe("drainOutbox", () => {
  it("creates upstream and adopts the provider identity", async () => {
    const { sync, scheduling } = seed();
    const event = localEvent(scheduling);
    sync.outbox.enqueue(event.id);
    sync.provider.createResults.push(ok({ externalId: "g_new", etag: "e1" }));

    const report = unwrap(await drainOutbox(sync, scheduling, CONNECTION_ID));

    expect(report.pushed).toBe(1);
    expect(sync.provider.calls).toContain("createEvent:work@google");
    expect(sync.provider.pushedPayloads[0].title).toBe("Locally made");
    const stored = scheduling.events.rows.get(event.id);
    expect(stored?.origin).toEqual({
      type: "synced",
      provider: "google",
      externalId: "g_new",
      etag: "e1",
    });
    expect(sync.outbox.rows.size).toBe(0);
  });

  it("patches an already-synced event and stores the fresh etag", async () => {
    const { sync, scheduling } = seed();
    const event = syncedEvent(scheduling);
    sync.outbox.enqueue(event.id);
    sync.provider.patchResults.push(ok({ etag: "e-after-push" }));

    const report = unwrap(await drainOutbox(sync, scheduling, CONNECTION_ID));

    expect(report.pushed).toBe(1);
    expect(sync.provider.calls).toContain("patchEvent:work@google:g1");
    const stored = scheduling.events.rows.get(event.id);
    expect(stored?.origin.type === "synced" && stored.origin.etag).toBe(
      "e-after-push",
    );
  });

  it("pushes a tombstoned delete, then hard-deletes locally", async () => {
    const { sync, scheduling } = seed();
    const event = syncedEvent(scheduling);
    await scheduling.events.tombstoneWithOutbox(event.id);
    sync.outbox.enqueue(event.id);

    const report = unwrap(await drainOutbox(sync, scheduling, CONNECTION_ID));

    expect(report.deleted).toBe(1);
    expect(sync.provider.calls).toContain("deleteEvent:work@google:g1");
    expect(scheduling.events.rows.has(event.id)).toBe(false);
    expect(sync.outbox.rows.size).toBe(0);
  });

  it("keeps the row with a failure record when the provider is down", async () => {
    const { sync, scheduling } = seed();
    const event = syncedEvent(scheduling);
    sync.outbox.enqueue(event.id);
    sync.provider.patchResults.push({
      ok: false,
      error: {
        type: "ProviderUnavailable",
        provider: "google",
        detail: "503",
        message: "google could not be reached: 503",
      },
    });

    const report = unwrap(await drainOutbox(sync, scheduling, CONNECTION_ID));

    expect(report.failed).toBe(1);
    const [row] = [...sync.outbox.rows.values()];
    expect(row.attempts).toBe(1);
    expect(row.lastError).toContain("503");
    // the local edit is never rolled back
    expect(scheduling.events.rows.get(event.id)?.title).toBe("Mirrored");
  });

  it("drops orphaned rows whose event is gone", async () => {
    const { sync, scheduling } = seed();
    sync.outbox.enqueue("ev_gone");

    const report = unwrap(await drainOutbox(sync, scheduling, CONNECTION_ID));

    expect(report.dropped).toBe(1);
    expect(sync.outbox.rows.size).toBe(0);
  });
});

describe("LWW on inbound vs pending push", () => {
  const inbound = (
    externalId: string,
    title: string,
    updatedAt: string | null,
  ): ExternalChange => ({
    kind: "upsert",
    event: {
      externalId,
      etag: "e-remote",
      title,
      description: null,
      updatedAt,
      when: {
        allDay: false,
        start: "2026-08-07T11:00:00Z",
        end: "2026-08-07T12:00:00Z",
      },
    },
  });

  it("a STILL-PENDING local edit wins over an older provider change", async () => {
    const { sync, scheduling } = seed();
    const event = syncedEvent(scheduling);
    await scheduling.events.save({ ...event, title: "Local newer" });
    sync.outbox.enqueue(event.id);
    // The push fails, so the row is still pending when inbound runs; the
    // provider's change carries a stamp far older than the local edit.
    sync.provider.patchResults.push({
      ok: false,
      error: {
        type: "ProviderUnavailable",
        provider: "google",
        detail: "503",
        message: "down",
      },
    });
    sync.provider.deltaSyncResults.push(
      ok({
        changes: [inbound("g1", "Remote older", "2020-01-01T00:00:00Z")],
        nextSyncToken: "st-1",
      }),
    );

    unwrap(await runConnectionSync(sync, scheduling, CONNECTION_ID));

    // local edit survives, and the push is still queued for the next drain
    expect(scheduling.events.rows.get(event.id)?.title).toBe("Local newer");
    expect(sync.outbox.rows.size).toBe(1);
  });

  it("provider wins with a newer stamp: outbox cancelled, change applied", async () => {
    const { sync, scheduling } = seed();
    const event = syncedEvent(scheduling);
    sync.outbox.enqueue(event.id);
    // Make the pending push fail so the row survives the drain — the
    // conflict is then decided by the inbound pass.
    sync.provider.patchResults.push({
      ok: false,
      error: {
        type: "ProviderUnavailable",
        provider: "google",
        detail: "503",
        message: "down",
      },
    });
    sync.provider.deltaSyncResults.push(
      ok({
        changes: [inbound("g1", "Remote newer", "2099-01-01T00:00:00Z")],
        nextSyncToken: "st-1",
      }),
    );

    unwrap(await runConnectionSync(sync, scheduling, CONNECTION_ID));

    expect(scheduling.events.rows.get(event.id)?.title).toBe("Remote newer");
    expect(sync.outbox.rows.size).toBe(0);
  });

  it("provider delete beats a pending local edit", async () => {
    const { sync, scheduling } = seed();
    const event = syncedEvent(scheduling);
    sync.outbox.enqueue(event.id);
    sync.provider.patchResults.push({
      ok: false,
      error: {
        type: "ProviderUnavailable",
        provider: "google",
        detail: "503",
        message: "down",
      },
    });
    sync.provider.deltaSyncResults.push(
      ok({
        changes: [{ kind: "delete", externalId: "g1" }],
        nextSyncToken: "st-1",
      }),
    );

    unwrap(await runConnectionSync(sync, scheduling, CONNECTION_ID));

    expect(scheduling.events.rows.has(event.id)).toBe(false);
    expect(sync.outbox.rows.size).toBe(0);
  });
});
