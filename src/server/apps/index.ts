/**
 * Public surface of the Apps context: the catalog, the install store, the
 * credential vault, and `AccessPort`. Capability engines (sync today,
 * contacts/notes later) take these as ports; the app layer reads installs
 * for the settings UI.
 */

import "server-only";

import { accessTokenPort } from "@/server/identity";

import type { AccessPort, CredentialVault, InstallationRepository } from "./application";
import { makeAccessPort } from "./infra/access";
import { DrizzleInstallationRepository } from "./infra/repositories";
import { DrizzleCredentialVault } from "./infra/vault";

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

export interface AppsPorts {
  readonly installs: InstallationRepository;
  readonly vault: CredentialVault;
  readonly access: AccessPort;
}

const installs = new DrizzleInstallationRepository();
const vault = new DrizzleCredentialVault();

export const apps: AppsPorts = {
  installs,
  vault,
  access: makeAccessPort({ tokens: accessTokenPort, vault }),
};
