/**
 * Typed sync errors. `ProviderUnauthorized` means the grant is gone (product
 * state → `revoked`, reconnect UI); `ProviderUnavailable` means this attempt
 * failed (→ `error`, retried on the next poll).
 */

export interface ProviderUnauthorized {
  readonly type: "ProviderUnauthorized";
  readonly provider: string;
  readonly message: string;
}

export interface ProviderUnavailable {
  readonly type: "ProviderUnavailable";
  readonly provider: string;
  readonly detail: string;
  readonly message: string;
}

/** The incremental cursor is invalid (Google's `410 Gone`) — full-sync again. */
export interface SyncTokenInvalid {
  readonly type: "SyncTokenInvalid";
  readonly provider: string;
  readonly message: string;
}

export interface ConnectionNotFound {
  readonly type: "ConnectionNotFound";
  readonly connectionId: string;
  readonly message: string;
}

export type SyncError =
  | ProviderUnauthorized
  | ProviderUnavailable
  | SyncTokenInvalid
  | ConnectionNotFound;

export const providerUnauthorized = (provider: string): ProviderUnauthorized => ({
  type: "ProviderUnauthorized",
  provider,
  message: `The ${provider} grant has been revoked or expired; reconnect to resume syncing.`,
});

export const providerUnavailable = (
  provider: string,
  detail: string,
): ProviderUnavailable => ({
  type: "ProviderUnavailable",
  provider,
  detail,
  message: `${provider} could not be reached: ${detail}`,
});

export const syncTokenInvalid = (provider: string): SyncTokenInvalid => ({
  type: "SyncTokenInvalid",
  provider,
  message: `${provider} invalidated the sync cursor; a full re-sync is required.`,
});

export const connectionNotFound = (connectionId: string): ConnectionNotFound => ({
  type: "ConnectionNotFound",
  connectionId,
  message: `No connection ${connectionId}.`,
});
