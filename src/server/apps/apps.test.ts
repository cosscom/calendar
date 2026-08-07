import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";

import { asInstallId, asUserId } from "../shared";
import { makeAccessPort } from "./infra/access";
import { open, seal } from "./infra/vault";
import { APP_CATALOG, appById, type AppInstall } from "./domain";

const KEY = randomBytes(32);

describe("the vault", () => {
  it("round-trips a payload and rejects the wrong key", () => {
    const sealed = seal({ token: "sk-live-123", region: "eu" }, KEY);
    expect(open(sealed, KEY)).toEqual({ token: "sk-live-123", region: "eu" });
    expect(open(sealed, randomBytes(32))).toBeNull();
  });

  it("rejects tampered ciphertext", () => {
    const sealed = seal({ token: "secret" }, KEY);
    const raw = Buffer.from(sealed, "base64");
    raw[raw.length - 1] ^= 0xff;
    expect(open(raw.toString("base64"), KEY)).toBeNull();
  });

  it("never seals the same plaintext to the same ciphertext (fresh IV)", () => {
    expect(seal({ token: "x" }, KEY)).not.toBe(seal({ token: "x" }, KEY));
  });
});

describe("the catalog", () => {
  it("knows google (oauth, metered) and ics (url, unmetered)", () => {
    expect(appById("google")).toMatchObject({
      auth: { kind: "oauth" },
      metered: true,
    });
    expect(appById("ics")).toMatchObject({
      auth: { kind: "url" },
      metered: false,
    });
    expect(appById("nope")).toBeNull();
    expect(APP_CATALOG.length).toBeGreaterThanOrEqual(2);
  });
});

describe("AccessPort", () => {
  const install = (over: Partial<AppInstall>): AppInstall => ({
    id: asInstallId("i1"),
    userId: asUserId("u1"),
    appId: "google",
    accountId: "acct_1",
    credentialId: null,
    label: "x",
    status: "active",
    lastError: null,
    settings: null,
    ...over,
  });

  const port = makeAccessPort({
    tokens: {
      getAccessToken: async ({ accountId }) =>
        accountId === "acct_1" ? "live-token" : null,
    },
    vault: {
      seal: async () => "cred_1",
      open: async (id) => (id === "cred_1" ? { token: "api-key-1" } : null),
      delete: async () => {},
    },
  });

  it("oauth installs resolve through the token port", async () => {
    expect(await port.access(install({}))).toEqual({
      kind: "bearer",
      token: "live-token",
    });
    expect(await port.access(install({ accountId: "gone" }))).toBeNull();
  });

  it("url apps get `none` — never null", async () => {
    expect(
      await port.access(install({ appId: "ics", accountId: null })),
    ).toEqual({ kind: "none" });
  });

  it("unknown apps resolve to nothing", async () => {
    expect(await port.access(install({ appId: "mystery" }))).toBeNull();
  });
});
