import { describe, expect, it } from "vitest";

import { makeFakePorts } from "../../scheduling/application/testing/fakes";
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
import { connectCalendars, disconnectConnection } from "./connect";
import { runConnectionSync } from "./sync";
import {
  makeFakeSyncPorts,
  unavailable,
  type FakeSyncPorts,
} from "./testing/fakes";
import type { FakePorts } from "../../scheduling/application/testing/fakes";

const OWNER = asUserId("user_1");
const CONNECTION_ID = asConnectionId("conn_1");

function seed(): { sync: FakeSyncPorts; scheduling: FakePorts; cc: ConnectionCalendar } {
  const sync = makeFakeSyncPorts();
  const scheduling = makeFakePorts();

  sync.accessTokens.tokens.set("acct_1", "token-1");
  sync.connections.connections.set(CONNECTION_ID, {
    id: CONNECTION_ID,
    userId: OWNER,
    provider: "google",
    accountId: "acct_1",
    accountLabel: "sean@example.com",
    status: "active",
    lastError: null,
  });

  const mirrored = unwrap(
    makeMirroredCalendar({
      id: asCalendarId("cal_m1"),
      ownerId: OWNER,
      name: "Work",
      color: "violet",
    }),
  );
  scheduling.calendars.rows.set(mirrored.id, mirrored);

  const cc: ConnectionCalendar = {
    id: "cc_1",
    connectionId: CONNECTION_ID,
    externalCalendarId: "work@group.calendar.google.com",
    calendarId: mirrored.id,
    syncToken: null,
    watchChannelId: null,
    watchResourceId: null,
    watchExpiresAt: null,
    watchToken: null,
    lastSyncedAt: null,
  };
  sync.connections.calendars.set(cc.id, cc);

  return { sync, scheduling, cc };
}

const upsert = (
  externalId: string,
  title: string,
  etag = "e1",
): ExternalChange => ({
  kind: "upsert",
  event: {
    externalId,
    etag,
    title,
    description: null,
    updatedAt: null,
    when: {
      allDay: false,
      start: "2026-08-07T09:00:00+01:00",
      end: "2026-08-07T10:00:00+01:00",
    },
  },
});

describe("runConnectionSync", () => {
  it("full-syncs on the first run, mirrors events, stores the cursor", async () => {
    const { sync, scheduling } = seed();
    sync.provider.fullSyncResults.push(
      ok({ changes: [upsert("g1", "Standup")], nextSyncToken: "st-1" }),
    );

    const result = await runConnectionSync(sync, scheduling, CONNECTION_ID);

    expect(unwrap(result).calendars).toEqual([
      {
        externalCalendarId: "work@group.calendar.google.com",
        upserted: 1,
        deleted: 0,
        skipped: 0,
      },
    ]);

    const mirrored = await scheduling.events.findByOrigin("google", "g1");
    expect(mirrored?.title).toBe("Standup");
    expect(mirrored?.calendarId).toBe("cal_m1");
    expect(mirrored?.ownerId).toBe(OWNER);
    expect(mirrored?.origin).toEqual({
      type: "synced",
      provider: "google",
      externalId: "g1",
      etag: "e1",
    });

    const [cc] = await sync.connections.listCalendars(CONNECTION_ID);
    expect(cc.syncToken).toBe("st-1");
    expect(cc.lastSyncedAt).not.toBeNull();
  });

  it("delta-syncs when a cursor exists, applying upserts and deletes", async () => {
    const { sync, scheduling } = seed();
    sync.provider.fullSyncResults.push(
      ok({ changes: [upsert("g1", "Standup")], nextSyncToken: "st-1" }),
    );
    await runConnectionSync(sync, scheduling, CONNECTION_ID);
    sync.provider.deltaSyncResults.push(
      ok({
        changes: [
          upsert("g1", "Standup (moved)", "e2"),
          { kind: "delete", externalId: "g-gone" },
          upsert("g2", "1:1"),
        ],
        nextSyncToken: "st-2",
      }),
    );

    const result = await runConnectionSync(sync, scheduling, CONNECTION_ID);

    expect(unwrap(result).calendars[0]).toMatchObject({
      upserted: 2,
      // deleting an event we never mirrored is a skip, not a failure
      deleted: 0,
      skipped: 1,
    });
    expect((await scheduling.events.findByOrigin("google", "g1"))?.title).toBe(
      "Standup (moved)",
    );
    expect(await scheduling.events.findByOrigin("google", "g2")).not.toBeNull();
    const [after] = await sync.connections.listCalendars(CONNECTION_ID);
    expect(after.syncToken).toBe("st-2");
  });

  it("suppresses echoes: a matching etag leaves the stored event untouched", async () => {
    const { sync, scheduling } = seed();
    sync.provider.fullSyncResults.push(
      ok({ changes: [upsert("g1", "Original", "same")], nextSyncToken: "st-1" }),
    );
    await runConnectionSync(sync, scheduling, CONNECTION_ID);

    sync.provider.deltaSyncResults.push(
      ok({
        changes: [upsert("g1", "Would clobber", "same")],
        nextSyncToken: "st-2",
      }),
    );
    await runConnectionSync(sync, scheduling, CONNECTION_ID);

    expect((await scheduling.events.findByOrigin("google", "g1"))?.title).toBe(
      "Original",
    );
  });

  it("keeps the mirrored id stable across upserts", async () => {
    const { sync, scheduling } = seed();
    sync.provider.fullSyncResults.push(
      ok({ changes: [upsert("g1", "v1", "e1")], nextSyncToken: "st-1" }),
    );
    await runConnectionSync(sync, scheduling, CONNECTION_ID);
    const before = await scheduling.events.findByOrigin("google", "g1");

    sync.provider.deltaSyncResults.push(
      ok({ changes: [upsert("g1", "v2", "e2")], nextSyncToken: "st-2" }),
    );
    await runConnectionSync(sync, scheduling, CONNECTION_ID);
    const after = await scheduling.events.findByOrigin("google", "g1");

    expect(after?.id).toBe(before?.id);
    expect(after?.title).toBe("v2");
  });

  it("falls back to a full sync on an invalidated cursor and removes ghosts", async () => {
    const { sync, scheduling } = seed();
    sync.provider.fullSyncResults.push(
      ok({
        changes: [upsert("g1", "Keep"), upsert("g2", "Ghost")],
        nextSyncToken: "st-1",
      }),
    );
    await runConnectionSync(sync, scheduling, CONNECTION_ID);

    // g2 was deleted remotely while the cursor was invalid.
    sync.provider.deltaSyncResults.push({
      ok: false,
      error: {
        type: "SyncTokenInvalid",
        provider: "google",
        message: "gone",
      },
    });
    sync.provider.fullSyncResults.push(
      ok({ changes: [upsert("g1", "Keep", "e9")], nextSyncToken: "st-2" }),
    );

    const result = await runConnectionSync(sync, scheduling, CONNECTION_ID);

    expect(unwrap(result).calendars[0].deleted).toBe(1);
    expect(await scheduling.events.findByOrigin("google", "g2")).toBeNull();
    expect(await scheduling.events.findByOrigin("google", "g1")).not.toBeNull();
  });

  it("marks the connection revoked when the grant is gone", async () => {
    const { sync, scheduling } = seed();
    sync.accessTokens.tokens.delete("acct_1");

    const result = await runConnectionSync(sync, scheduling, CONNECTION_ID);

    expect(result.ok).toBe(false);
    expect(sync.connections.connections.get(CONNECTION_ID)?.status).toBe(
      "revoked",
    );
  });

  it("marks the connection errored on a provider failure, and recovers", async () => {
    const { sync, scheduling } = seed();
    sync.provider.fullSyncResults.push(unavailable());
    await runConnectionSync(sync, scheduling, CONNECTION_ID);
    expect(sync.connections.connections.get(CONNECTION_ID)?.status).toBe("error");

    sync.provider.fullSyncResults.push(
      ok({ changes: [], nextSyncToken: "st-1" }),
    );
    await runConnectionSync(sync, scheduling, CONNECTION_ID);
    expect(sync.connections.connections.get(CONNECTION_ID)?.status).toBe("active");
  });

  it("does not touch a local event during reconcile", async () => {
    const { sync, scheduling } = seed();
    // A local event living in the mirrored calendar must survive a full sync.
    const local = unwrap(
      makeEvent({
        id: asEventId("local_1"),
        calendarId: asCalendarId("cal_m1"),
        ownerId: OWNER,
        title: "Mine",
        when: {
          allDay: false,
          start: "2026-08-07T12:00:00Z",
          end: "2026-08-07T13:00:00Z",
        },
      }),
    );
    await scheduling.events.save(local);

    sync.provider.fullSyncResults.push(
      ok({ changes: [], nextSyncToken: "st-1" }),
    );
    await runConnectionSync(sync, scheduling, CONNECTION_ID);

    expect(await scheduling.events.findById(local.id)).not.toBeNull();
  });
});

describe("connectCalendars / disconnectConnection", () => {
  it("mirrors selections, is idempotent, and unmirrors deselections", async () => {
    const sync = makeFakeSyncPorts();
    const scheduling = makeFakePorts();
    sync.accessTokens.tokens.set("acct_1", "token-1");

    const first = await connectCalendars(sync, scheduling, {
      userId: OWNER,
      accountId: "acct_1",
      accountLabel: "sean@example.com",
      selections: [
        { externalId: "primary", name: "Personal" },
        { externalId: "work", name: "Work" },
      ],
    });
    const connectionId = unwrap(first).id;

    const calendars = await sync.connections.listCalendars(connectionId);
    expect(calendars).toHaveLength(2);
    for (const cc of calendars) {
      const mirrored = await scheduling.calendars.findById(cc.calendarId);
      expect(mirrored?.kind).toBe("mirrored");
      expect(mirrored?.ownerId).toBe(OWNER);
    }

    // Re-connect keeping only "work": same connection, "primary" unmirrored.
    const again = await connectCalendars(sync, scheduling, {
      userId: OWNER,
      accountId: "acct_1",
      accountLabel: "sean@example.com",
      selections: [{ externalId: "work", name: "Work" }],
    });
    expect(unwrap(again).id).toBe(connectionId);

    const after = await sync.connections.listCalendars(connectionId);
    expect(after).toHaveLength(1);
    expect(after[0].externalCalendarId).toBe("work");
    // the kept mirror is the SAME calendar row — resync state survives
    expect(after[0].calendarId).toBe(
      calendars.find((c) => c.externalCalendarId === "work")?.calendarId,
    );
  });

  it("disconnect removes the connection and its mirrored calendars", async () => {
    const { sync, scheduling, cc } = seed();
    sync.provider.fullSyncResults.push(
      ok({ changes: [upsert("g1", "Standup")], nextSyncToken: "st-1" }),
    );
    await runConnectionSync(sync, scheduling, CONNECTION_ID);

    const result = await disconnectConnection(sync, scheduling, CONNECTION_ID);

    expect(result.ok).toBe(true);
    expect(sync.connections.connections.size).toBe(0);
    expect(await scheduling.calendars.findById(cc.calendarId)).toBeNull();
  });
});
