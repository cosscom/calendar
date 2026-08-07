import type { ConnectionId } from "@/server/shared";

/**
 * AccessTokenPort — the identity context's contract with `sync`.
 *
 * `sync` needs a usable provider access token; it must never learn how refresh
 * tokens are stored, when they expire, or that Better Auth exists. That is the
 * whole point of this port: token mechanics stay behind it.
 */
export interface AccessTokenPort {
  /**
   * A currently-valid access token for the provider account behind
   * `connectionId`, refreshing it first if needed.
   *
   * Returns `null` when the grant is gone — revoked, or consent withdrawn.
   * That is a product state (the UI shows a reconnect prompt), not an error.
   */
  getAccessToken(connectionId: ConnectionId): Promise<string | null>;
}

/**
 * Placeholder until milestone 3 (Google sync, inbound).
 *
 * The real implementation calls Better Auth's `getAccessToken` for the
 * `account` row that the `CalendarConnection` points at. It can't be written
 * yet because no connection table exists — but the port can, so `sync`'s
 * application layer is writable against a stable contract from day one.
 */
export const notImplementedAccessTokenPort: AccessTokenPort = {
  async getAccessToken(connectionId) {
    throw new Error(
      `AccessTokenPort is not implemented yet (milestone 3); asked for connection ${connectionId}`,
    );
  },
};
