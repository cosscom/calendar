/**
 * The conferencing capability — an on-demand action, not a sync. Called
 * inline (the panel's "Create link"), it finds the user's conferencing
 * install and asks its adapter for a join URL.
 */

import { type Result, type UserId, err, ok } from "@/server/shared";

import { appById } from "../domain";
import type {
  AccessPort,
  ConferencingProviderPort,
  InstallationRepository,
  MeetingInput,
} from "./ports";

export type MeetingLinkError =
  | { readonly type: "NoConferencingApp"; readonly message: string }
  | { readonly type: "AccessGone"; readonly message: string }
  | { readonly type: "ProviderFailed"; readonly message: string };

export interface ConferencingPorts {
  readonly installs: InstallationRepository;
  readonly access: AccessPort;
  readonly conferencing: readonly ConferencingProviderPort[];
}

export async function createMeetingLink(
  ports: ConferencingPorts,
  userId: UserId,
  input: MeetingInput,
): Promise<Result<{ joinUrl: string; appId: string }, MeetingLinkError>> {
  const installs = await ports.installs.listByUser(userId);
  const install = installs.find(
    (i) =>
      i.status !== "revoked" &&
      appById(i.appId)?.kinds.includes("conferencing") &&
      (!i.settings?.enabledKinds || i.settings.enabledKinds.includes("conferencing")),
  );
  if (!install)
    return err({
      type: "NoConferencingApp",
      message: "No conferencing app is installed.",
    });

  const provider = ports.conferencing.find((p) => p.appId === install.appId);
  if (!provider)
    return err({
      type: "NoConferencingApp",
      message: `no adapter for "${install.appId}"`,
    });

  const access = await ports.access.access(install);
  if (!access)
    return err({
      type: "AccessGone",
      message: "The app's credentials no longer work — reconnect it.",
    });

  const created = await provider.createMeetingLink(access, input);
  if (!created.ok)
    return err({ type: "ProviderFailed", message: created.error.message });
  return ok({ joinUrl: created.value.joinUrl, appId: install.appId });
}
