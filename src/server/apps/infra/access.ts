/**
 * `AccessPort` — the one place install → usable credential is resolved. The
 * app's catalog entry decides the arm: oauth goes through identity's
 * auto-refreshing token port, apiKey opens the vault, url/none need nothing.
 */

import type { AccessTokenPort } from "@/server/identity";

import { appById } from "../domain";
import type { Access, AccessPort, CredentialVault } from "../application/ports";
import type { AppInstall } from "../domain";

/** Apps whose payload isn't itself a bearer token mint one here (Zoom S2S). */
export type TokenExchanger = (
  payload: Record<string, string>,
  credentialId: string,
) => Promise<string | null>;

export function makeAccessPort(deps: {
  tokens: AccessTokenPort;
  vault: CredentialVault;
  exchangers?: Record<string, TokenExchanger>;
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
          if (!payload) return null;
          const exchange = deps.exchangers?.[install.appId];
          const token = exchange
            ? await exchange(payload, install.credentialId)
            : (payload.token ?? null);
          return token ? { kind: "bearer", token } : null;
        }
        case "url":
        case "none":
          return { kind: "none" };
      }
    },
  };
}
