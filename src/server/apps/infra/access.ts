/**
 * `AccessPort` — the one place install → usable credential is resolved. The
 * app's catalog entry decides the arm: oauth goes through identity's
 * auto-refreshing token port, apiKey opens the vault, url/none need nothing.
 */

import type { AccessTokenPort } from "@/server/identity";

import { appById } from "../domain";
import type { Access, AccessPort, CredentialVault } from "../application/ports";
import type { AppInstall } from "../domain";

export function makeAccessPort(deps: {
  tokens: AccessTokenPort;
  vault: CredentialVault;
}): AccessPort {
  return {
    async access(install: AppInstall): Promise<Access | null> {
      const app = appById(install.appId);
      if (!app) return null;

      switch (app.auth.kind) {
        case "oauth": {
          if (!install.accountId) return null;
          const token = await deps.tokens.getAccessToken({
            provider: install.appId,
            accountId: install.accountId,
          });
          return token ? { kind: "bearer", token } : null;
        }
        case "apiKey": {
          if (!install.credentialId) return null;
          const payload = await deps.vault.open(install.credentialId);
          return payload?.token ? { kind: "bearer", token: payload.token } : null;
        }
        case "url":
        case "none":
          return { kind: "none" };
      }
    },
  };
}
