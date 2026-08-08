/**
 * Install/uninstall for apiKey apps. OAuth installs keep going through the
 * sync context's connect flow (they need the calendar picker); feeds through
 * subscribe. Here: validate the pasted secrets, seal them, one install row.
 */

import {
  type InstallId,
  type Result,
  type UserId,
  err,
  ok,
} from "@/server/shared";

import { appById } from "../domain";
import type { AppInstall } from "../domain";
import type {
  CredentialProbePort,
  CredentialVault,
  InstallationRepository,
} from "./ports";

export type InstallError =
  | { readonly type: "UnknownApp"; readonly message: string }
  | { readonly type: "InvalidCredentials"; readonly message: string }
  | { readonly type: "InstallLimitReached"; readonly message: string };

export interface InstallApiKeyPorts {
  readonly installs: InstallationRepository;
  readonly vault: CredentialVault;
  readonly probe: CredentialProbePort;
  readonly entitlements: { maxConnections(userId: UserId): Promise<number> };
  readonly newId: () => string;
}

export async function installApiKeyApp(
  ports: InstallApiKeyPorts,
  input: {
    userId: UserId;
    appId: string;
    payload: Record<string, string>;
  },
): Promise<Result<AppInstall, InstallError>> {
  const app = appById(input.appId);
  if (!app || app.auth.kind !== "apiKey")
    return err({ type: "UnknownApp", message: `no apiKey app "${input.appId}"` });

  for (const field of app.auth.fields) {
    if (!input.payload[field.key]?.trim())
      return err({
        type: "InvalidCredentials",
        message: `${field.label} is required`,
      });
  }

  if (app.metered) {
    const limit = await ports.entitlements.maxConnections(input.userId);
    const current = await ports.installs.countActiveMetered(input.userId);
    if (current >= limit)
      return err({
        type: "InstallLimitReached",
        message: "Your plan's connected-app limit is reached.",
      });
  }

  const label = await ports.probe.probe(input.appId, input.payload);
  if (label === null)
    return err({
      type: "InvalidCredentials",
      message: "The credentials didn't work — check each value.",
    });

  const credentialId = await ports.vault.seal({
    userId: input.userId,
    appId: input.appId,
    payload: input.payload,
  });

  const install: AppInstall = {
    id: ports.newId() as InstallId,
    userId: input.userId,
    appId: input.appId,
    accountId: null,
    credentialId,
    label: label || app.name,
    status: "active",
    lastError: null,
    settings: null,
  };
  await ports.installs.save(install);
  return ok(install);
}

/** Credential cleanup on top of the plain row delete. */
export async function uninstallApp(
  ports: Pick<InstallApiKeyPorts, "installs" | "vault">,
  installId: InstallId,
): Promise<void> {
  const install = await ports.installs.findById(installId);
  if (!install) return;
  if (install.credentialId) await ports.vault.delete(install.credentialId);
  await ports.installs.delete(installId);
}
