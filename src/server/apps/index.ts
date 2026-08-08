/**
 * Public surface of the Apps context: the catalog, the install store, the
 * credential vault, and `AccessPort`. Capability engines (sync today,
 * contacts/notes later) take these as ports; the app layer reads installs
 * for the settings UI.
 */

import "server-only";

import { accessTokenPort } from "@/server/identity";

import { getEntitlements } from "@/server/billing";
import { type InstallId, type UserId, newId } from "@/server/shared";

import type {
  AccessPort,
  ConferencingProviderPort,
  CredentialVault,
  InstallationRepository,
  MeetingInput,
} from "./application";
import { createMeetingLink } from "./application/conferencing";
import { installApiKeyApp, uninstallApp } from "./application/install";
import { makeAccessPort } from "./infra/access";
import { DrizzleInstallationRepository } from "./infra/repositories";
import { DrizzleCredentialVault } from "./infra/vault";
import { ZoomConferencingAdapter, probeZoom, zoomAccessToken } from "./infra/zoom";

export { APP_CATALOG, appById } from "./domain";
export { isSyncable, markActive, markError, markRevoked } from "./domain";
export type {
  AppDefinition,
  AppInstall,
  AppKind,
  AuthMethod,
  InstallStatus,
} from "./domain";
export type { Access, AccessPort, CredentialVault, InstallationRepository } from "./application";
export type { InstallError } from "./application/install";
export type { MeetingLinkError } from "./application/conferencing";

export interface AppsPorts {
  readonly installs: InstallationRepository;
  readonly vault: CredentialVault;
  readonly access: AccessPort;
  readonly conferencing: readonly ConferencingProviderPort[];
}

const installs = new DrizzleInstallationRepository();
const vault = new DrizzleCredentialVault();

export const apps: AppsPorts = {
  installs,
  vault,
  access: makeAccessPort({
    tokens: accessTokenPort,
    vault,
    exchangers: { zoom: (payload, id) => zoomAccessToken(payload, id) },
  }),
  conferencing: [new ZoomConferencingAdapter()],
};

const probes = { zoom: probeZoom } as const;

export const installApp = (input: {
  userId: UserId;
  appId: string;
  payload: Record<string, string>;
}) =>
  installApiKeyApp(
    {
      installs,
      vault,
      probe: {
        probe: (appId, payload) =>
          appId in probes
            ? probes[appId as keyof typeof probes](payload)
            : Promise.resolve(null),
      },
      entitlements: {
        maxConnections: async (userId) =>
          (await getEntitlements(userId)).maxConnections,
      },
      newId,
    },
    input,
  );

export const removeInstall = (installId: InstallId) =>
  uninstallApp({ installs, vault }, installId);

export const requestMeetingLink = (userId: UserId, input: MeetingInput) =>
  createMeetingLink(apps, userId, input);
