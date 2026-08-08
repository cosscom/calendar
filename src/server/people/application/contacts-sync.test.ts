import { describe, expect, it } from "vitest";

import type { AppInstall } from "@/server/apps/domain";
import { asInstallId, asUserId } from "@/server/shared";

import { syncContacts } from "./contacts-sync";
import type { ContactsPage, ContactsProviderPort } from "./ports";
import { makeFakePeoplePorts } from "./testing/fakes";

const USER = asUserId("u1");

const install = (overrides: Partial<AppInstall> = {}): AppInstall => ({
  id: asInstallId("in1"),
  userId: USER,
  appId: "google",
  accountId: "acc1",
  credentialId: null,
  label: "sean@example.com",
  status: "active",
  lastError: null,
  settings: null,
  ...overrides,
});

const page = (
  contacts: ContactsPage["contacts"],
  nextSyncToken = "tok-next",
): ContactsPage => ({ contacts, nextSyncToken });

class FakeContactsProvider implements ContactsProviderPort {
  readonly appId = "google";
  fullCalls = 0;
  deltaCalls = 0;
  full: ContactsPage = page([]);
  delta: ContactsPage | "cursorInvalid" = page([]);

  async fullContacts() {
    this.fullCalls += 1;
    return { ok: true as const, value: this.full };
  }

  async deltaContacts() {
    this.deltaCalls += 1;
    if (this.delta === "cursorInvalid")
      return {
        ok: false as const,
        error: { type: "cursorInvalid" as const, message: "expired" },
      };
    return { ok: true as const, value: this.delta };
  }
}

function setup(installOverrides: Partial<AppInstall> = {}) {
  const ports = makeFakePeoplePorts();
  const provider = new FakeContactsProvider();
  ports.contactsProviders = [provider];
  const row = install(installOverrides);
  void ports.installs.save(row);
  return { ports, provider, row };
}

describe("syncContacts", () => {
  it("full-syncs on first run and stores the cursor", async () => {
    const { ports, provider, row } = setup();
    provider.full = page([
      { emails: ["ada@example.com"], displayName: "Ada", photoUrl: "p.jpg" },
    ]);

    const summary = await syncContacts(ports, row.id);

    expect(summary).toEqual({ status: "synced", upserted: 1 });
    expect(provider.fullCalls).toBe(1);
    const saved = await ports.installs.findById(row.id);
    expect(saved?.settings?.contactsSyncToken).toBe("tok-next");
    const map = await ports.people.mapContactProfiles(USER, ["ada@example.com"]);
    expect(map.get("ada@example.com")?.displayName).toBe("Ada");
  });

  it("delta-syncs when a cursor exists", async () => {
    const { ports, provider, row } = setup({
      settings: { contactsSyncToken: "tok-old" },
    });
    provider.delta = page(
      [{ emails: ["bob@example.com"], displayName: "Bob", photoUrl: null }],
      "tok-2",
    );

    const summary = await syncContacts(ports, row.id);

    expect(summary.status).toBe("synced");
    expect(provider.deltaCalls).toBe(1);
    expect(provider.fullCalls).toBe(0);
    const saved = await ports.installs.findById(row.id);
    expect(saved?.settings?.contactsSyncToken).toBe("tok-2");
  });

  it("falls back to a full sync when the cursor expired, replacing stale profiles", async () => {
    const { ports, provider, row } = setup({
      settings: { contactsSyncToken: "tok-old" },
    });
    await ports.people.upsertContactProfiles([
      {
        userId: USER,
        email: "stale@example.com",
        displayName: "Stale",
        photoUrl: null,
        installId: row.id,
      },
    ]);
    provider.delta = "cursorInvalid";
    provider.full = page([
      { emails: ["ada@example.com"], displayName: "Ada", photoUrl: null },
    ]);

    const summary = await syncContacts(ports, row.id);

    expect(summary.status).toBe("synced");
    expect(provider.fullCalls).toBe(1);
    const stale = await ports.people.mapContactProfiles(USER, ["stale@example.com"]);
    expect(stale.size).toBe(0);
  });

  it("skips without the contacts entitlement", async () => {
    const { ports, provider, row } = setup();
    ports.contactsEntitled = false;
    provider.full = page([
      { emails: ["ada@example.com"], displayName: "Ada", photoUrl: null },
    ]);

    expect(await syncContacts(ports, row.id)).toEqual(skippedSummary());
    expect(provider.fullCalls).toBe(0);
  });

  it("skips when the install disabled the contacts kind", async () => {
    const { ports, provider, row } = setup({
      settings: { enabledKinds: ["calendar"] },
    });
    expect(await syncContacts(ports, row.id)).toEqual(skippedSummary());
    expect(provider.fullCalls).toBe(0);
  });

  it("skips apps whose catalog entry has no contacts kind", async () => {
    const { ports, row } = setup({ appId: "ics", accountId: null });
    expect(await syncContacts(ports, row.id)).toEqual(skippedSummary());
  });

  it("skips revoked installs and gone grants", async () => {
    const revoked = setup({ status: "revoked" });
    expect(await syncContacts(revoked.ports, revoked.row.id)).toEqual(
      skippedSummary(),
    );

    const gone = setup();
    gone.ports.accessToken = null;
    expect(await syncContacts(gone.ports, gone.row.id)).toEqual(skippedSummary());
  });
});

const skippedSummary = () => ({ status: "skipped", upserted: 0 });
