import { describe, expect, it } from "vitest";

import { makeFakePorts } from "../../scheduling/application/testing/fakes";
import { asConnectionId, asUserId, unwrap } from "../../shared";
import { connectCalendars, subscribeIcsFeed } from "./connect";
import { type FakeSyncPorts, makeFakeSyncPorts } from "./testing/fakes";

const USER = asUserId("user_1");

function seed(limit = 1) {
  const sync = makeFakeSyncPorts();
  const scheduling = makeFakePorts();
  sync.entitlements.limit = limit;
  return { sync, scheduling };
}

function authedConnection(sync: FakeSyncPorts, accountId: string) {
  const id = asConnectionId(`conn_${accountId}`);
  sync.installs.installs.set(id, {
    id,
    userId: USER,
    appId: "google",
    accountId,
    label: `${accountId}@example.com`,
    credentialId: null,
    settings: null,
    status: "active",
    lastError: null,
  });
  return id;
}

const connect = (
  ports: ReturnType<typeof seed>,
  accountId: string,
  selections: Array<{ externalId: string; name: string }> = [],
) =>
  connectCalendars(ports.sync, ports.scheduling, {
    userId: USER,
    accountId,
    accountLabel: `${accountId}@example.com`,
    selections,
  });

describe("the connection meter", () => {
  it("rejects a second authed connect at limit 1", async () => {
    const ports = seed(1);
    authedConnection(ports.sync, "acct_1");

    const result = await connect(ports, "acct_2");

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.type).toBe("ConnectionLimitReached");
      if (result.error.type === "ConnectionLimitReached") {
        expect(result.error.limit).toBe(1);
      }
    }
  });

  it("lets a reconnect through at the limit", async () => {
    const ports = seed(1);
    const id = authedConnection(ports.sync, "acct_1");
    ports.sync.installs.installs.set(id, {
      ...ports.sync.installs.installs.get(id)!,
      status: "expired",
    });

    const result = unwrap(await connect(ports, "acct_1"));
    expect(result.id).toBe(id);
    expect(result.status).toBe("active");
  });

  it("does not count ICS feeds", async () => {
    const ports = seed(1);
    unwrap(
      await subscribeIcsFeed(ports.sync, ports.scheduling, {
        userId: USER,
        url: "https://example.com/team.ics",
      }),
    );

    const result = await connect(ports, "acct_1");
    expect(result.ok).toBe(true);
  });

  it("lets calendar re-selection through at the limit", async () => {
    const ports = seed(1);
    authedConnection(ports.sync, "acct_1");

    const result = unwrap(
      await connect(ports, "acct_1", [
        { externalId: "work@google", name: "Work" },
      ]),
    );

    const calendars = await ports.sync.calendars.listByInstall(result.id);
    expect(calendars).toHaveLength(1);
  });

  it("allows a second connect above the limit", async () => {
    const ports = seed(2);
    authedConnection(ports.sync, "acct_1");

    const result = await connect(ports, "acct_2");
    expect(result.ok).toBe(true);
  });
});
