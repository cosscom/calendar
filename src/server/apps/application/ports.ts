import type { InstallId, UserId } from "@/server/shared";

import type { AppInstall } from "../domain";

export interface InstallationRepository {
  findById(id: InstallId): Promise<AppInstall | null>;
  findByAccountId(accountId: string): Promise<AppInstall | null>;
  listByUser(userId: UserId): Promise<AppInstall[]>;
  listActive(): Promise<AppInstall[]>;
  /** Installs of METERED apps, status ≠ revoked — the billing meter's count. */
  countActiveMetered(userId: UserId): Promise<number>;
  save(install: AppInstall): Promise<void>;
  delete(id: InstallId): Promise<void>;
}

/**
 * Sealed secrets for apiKey apps. The application layer holds opaque ids;
 * plaintext exists only inside the vault implementation and `AccessPort`.
 */
export interface CredentialVault {
  seal(input: {
    userId: UserId;
    appId: string;
    payload: Record<string, string>;
  }): Promise<string>;
  open(credentialId: string): Promise<Record<string, string> | null>;
  delete(credentialId: string): Promise<void>;
}

/**
 * What an adapter call gets to authenticate with. `none` is a real answer
 * (public feeds); `null` from `access()` means the grant is GONE — a
 * product state (reconnect UI), never an error.
 */
export type Access =
  | { readonly kind: "bearer"; readonly token: string }
  | { readonly kind: "none" };

export interface AccessPort {
  access(install: AppInstall): Promise<Access | null>;
}
