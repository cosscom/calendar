/**
 * One installed app instance. Generalizes what `sync` called a
 * `CalendarConnection`: the credential reference, the label, and the status
 * machine live here; capability-specific state (mirrored calendars, sync
 * cursors) stays with the capability engine that owns it.
 */

import type { InstallId, UserId } from "@/server/shared";

export type InstallStatus = "active" | "expired" | "revoked" | "error";

export interface InstallSettings {
  /** Kinds the user switched on for this install; absent = all available. */
  readonly enabledKinds?: readonly string[];
  /** The contacts capability's delta cursor. */
  readonly contactsSyncToken?: string;
}

export interface AppInstall {
  readonly id: InstallId;
  readonly userId: UserId;
  /** Catalog id — `"google"`, `"ics"`, … */
  readonly appId: string;
  /** Better Auth `account.id`; null unless the app's auth is oauth. */
  readonly accountId: string | null;
  /** `app_credentials.id`; null unless the app's auth is apiKey. */
  readonly credentialId: string | null;
  /** What the settings UI shows — an email, a feed name, a workspace. */
  readonly label: string;
  readonly status: InstallStatus;
  readonly lastError: string | null;
  readonly settings: InstallSettings | null;
}

export const markActive = (i: AppInstall): AppInstall =>
  i.status === "active" && i.lastError === null
    ? i
    : { ...i, status: "active", lastError: null };

export const markRevoked = (i: AppInstall): AppInstall => ({
  ...i,
  status: "revoked",
  lastError: null,
});

export const markError = (i: AppInstall, detail: string): AppInstall => ({
  ...i,
  status: "error",
  lastError: detail,
});

/** A revoked install needs the user, not a retry loop. */
export const isSyncable = (i: AppInstall): boolean => i.status !== "revoked";
