import { describe, expect, it } from "vitest";

import { asInstallId, asUserId } from "@/server/shared";

import type { AppInstall } from "../domain";
import { createMeetingLink } from "./conferencing";
import { installApiKeyApp, uninstallApp } from "./install";
import type {
  Access,
  ConferencingProviderPort,
  InstallationRepository,
  MeetingInput,
} from "./ports";

const USER = asUserId("u1");

class FakeInstalls implements InstallationRepository {
  readonly rows = new Map<string, AppInstall>();

  async findById(id: string) {
    return this.rows.get(id) ?? null;
  }
  async findByAccountId(accountId: string) {
    return (
      [...this.rows.values()].find((i) => i.accountId === accountId) ?? null
    );
  }
  async listByUser(userId: string) {
    return [...this.rows.values()].filter((i) => i.userId === userId);
  }
  async listActive() {
    return [...this.rows.values()].filter((i) => i.status === "active");
  }
  async countActiveMetered(userId: string) {
    return [...this.rows.values()].filter(
      (i) => i.userId === userId && i.status !== "revoked" && i.appId !== "ics",
    ).length;
  }
  async save(install: AppInstall) {
    this.rows.set(install.id, install);
  }
  async delete(id: string) {
    this.rows.delete(id);
  }
}

class FakeVault {
  readonly sealed = new Map<string, Record<string, string>>();
  private n = 0;

  async seal(input: { payload: Record<string, string> }) {
    const id = `cred_${++this.n}`;
    this.sealed.set(id, input.payload);
    return id;
  }
  async open(id: string) {
    return this.sealed.get(id) ?? null;
  }
  async delete(id: string) {
    this.sealed.delete(id);
  }
}

const ZOOM_PAYLOAD = {
  accountId: "acc",
  clientId: "cid",
  clientSecret: "sec",
};

function setup({ limit = 5, probeLabel = "zoom@example.com" as string | null } = {}) {
  const installs = new FakeInstalls();
  const vault = new FakeVault();
  let n = 0;
  return {
    installs,
    vault,
    ports: {
      installs,
      vault,
      probe: { probe: async () => probeLabel },
      entitlements: { maxConnections: async () => limit },
      newId: () => `in_${++n}`,
    },
  };
}

describe("installApiKeyApp", () => {
  it("probes, seals, and saves an active install", async () => {
    const { ports, vault, installs } = setup();

    const result = await installApiKeyApp(ports, {
      userId: USER,
      appId: "zoom",
      payload: ZOOM_PAYLOAD,
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.label).toBe("zoom@example.com");
    expect(result.value.status).toBe("active");
    expect(result.value.credentialId).toBeTruthy();
    expect(vault.sealed.get(result.value.credentialId!)).toEqual(ZOOM_PAYLOAD);
    expect(installs.rows.size).toBe(1);
  });

  it("rejects missing fields before probing", async () => {
    const { ports } = setup();
    const result = await installApiKeyApp(ports, {
      userId: USER,
      appId: "zoom",
      payload: { accountId: "acc", clientId: "cid", clientSecret: " " },
    });
    expect(!result.ok && result.error.type).toBe("InvalidCredentials");
  });

  it("rejects bad credentials without persisting anything", async () => {
    const { ports, vault, installs } = setup({ probeLabel: null });
    const result = await installApiKeyApp(ports, {
      userId: USER,
      appId: "zoom",
      payload: ZOOM_PAYLOAD,
    });
    expect(!result.ok && result.error.type).toBe("InvalidCredentials");
    expect(vault.sealed.size).toBe(0);
    expect(installs.rows.size).toBe(0);
  });

  it("meters against the plan's install limit", async () => {
    const { ports, installs } = setup({ limit: 1 });
    await installs.save({
      id: asInstallId("existing"),
      userId: USER,
      appId: "google",
      accountId: "acc",
      credentialId: null,
      label: "g",
      status: "active",
      lastError: null,
      settings: null,
    });

    const result = await installApiKeyApp(ports, {
      userId: USER,
      appId: "zoom",
      payload: ZOOM_PAYLOAD,
    });
    expect(!result.ok && result.error.type).toBe("InstallLimitReached");
  });

  it("rejects apps that are not apiKey", async () => {
    const { ports } = setup();
    const result = await installApiKeyApp(ports, {
      userId: USER,
      appId: "google",
      payload: {},
    });
    expect(!result.ok && result.error.type).toBe("UnknownApp");
  });
});

describe("uninstallApp", () => {
  it("deletes the credential with the install", async () => {
    const { ports, vault, installs } = setup();
    const installed = await installApiKeyApp(ports, {
      userId: USER,
      appId: "zoom",
      payload: ZOOM_PAYLOAD,
    });
    if (!installed.ok) throw new Error("install failed");

    await uninstallApp(ports, installed.value.id);

    expect(installs.rows.size).toBe(0);
    expect(vault.sealed.size).toBe(0);
  });
});

describe("createMeetingLink", () => {
  const meeting: MeetingInput = {
    title: "Standup",
    startAt: new Date("2026-08-10T10:00:00Z"),
    endAt: new Date("2026-08-10T10:30:00Z"),
  };

  function conferencingSetup() {
    const base = setup();
    const calls: MeetingInput[] = [];
    const provider: ConferencingProviderPort = {
      appId: "zoom",
      async createMeetingLink(_access: Access, input) {
        calls.push(input);
        return { ok: true, value: { joinUrl: "https://zoom.us/j/1" } };
      },
    };
    const ports = {
      installs: base.installs,
      access: {
        access: async () => ({ kind: "bearer", token: "tok" }) as Access,
      },
      conferencing: [provider],
    };
    return { ...base, ports, calls };
  }

  it("uses the user's conferencing install", async () => {
    const { ports, installs, calls } = conferencingSetup();
    await installs.save({
      id: asInstallId("z1"),
      userId: USER,
      appId: "zoom",
      accountId: null,
      credentialId: "cred_1",
      label: "zoom@example.com",
      status: "active",
      lastError: null,
      settings: null,
    });

    const result = await createMeetingLink(ports, USER, meeting);

    expect(result.ok && result.value.joinUrl).toBe("https://zoom.us/j/1");
    expect(result.ok && result.value.appId).toBe("zoom");
    expect(calls).toHaveLength(1);
  });

  it("fails cleanly with no conferencing install", async () => {
    const { ports } = conferencingSetup();
    const result = await createMeetingLink(ports, USER, meeting);
    expect(!result.ok && result.error.type).toBe("NoConferencingApp");
  });

  it("skips installs that disabled the conferencing kind", async () => {
    const { ports, installs } = conferencingSetup();
    await installs.save({
      id: asInstallId("z1"),
      userId: USER,
      appId: "zoom",
      accountId: null,
      credentialId: "cred_1",
      label: "z",
      status: "active",
      lastError: null,
      settings: { enabledKinds: [] },
    });
    const result = await createMeetingLink(ports, USER, meeting);
    expect(!result.ok && result.error.type).toBe("NoConferencingApp");
  });

  it("reports a gone grant as AccessGone", async () => {
    const { ports, installs } = conferencingSetup();
    ports.access.access = async () => null as unknown as Access;
    await installs.save({
      id: asInstallId("z1"),
      userId: USER,
      appId: "zoom",
      accountId: null,
      credentialId: "cred_1",
      label: "z",
      status: "active",
      lastError: null,
      settings: null,
    });
    const result = await createMeetingLink(ports, USER, meeting);
    expect(!result.ok && result.error.type).toBe("AccessGone");
  });
});
