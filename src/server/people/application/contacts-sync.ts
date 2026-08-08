/**
 * The contacts capability sweep — inbound only. Reads the provider's address
 * book and upserts enrichment profiles; a full sync replaces the install's
 * profiles wholesale, which is also how stale entries age out (Google expires
 * person sync tokens after ~7 days, forcing a periodic full pass).
 */

import { appById } from "@/server/apps/domain";
import type { UserId } from "@/server/shared";

import type {
  ContactProfile,
  ContactsPage,
  PeoplePorts,
} from "./ports";

export interface ContactsSyncSummary {
  readonly status: "synced" | "skipped";
  readonly upserted: number;
}

const skipped: ContactsSyncSummary = { status: "skipped", upserted: 0 };

const contactsEnabled = (enabledKinds?: readonly string[]): boolean =>
  !enabledKinds || enabledKinds.includes("contacts");

function toProfiles(
  page: ContactsPage,
  userId: UserId,
  installId: string,
): ContactProfile[] {
  const byEmail = new Map<string, ContactProfile>();
  for (const contact of page.contacts)
    for (const email of contact.emails)
      byEmail.set(email, {
        userId,
        email,
        displayName: contact.displayName,
        photoUrl: contact.photoUrl,
        installId,
      });
  return [...byEmail.values()];
}

export async function syncContacts(
  ports: PeoplePorts,
  installId: string,
): Promise<ContactsSyncSummary> {
  const install = await ports.installs.findById(installId);
  if (!install || install.status === "revoked") return skipped;
  if (!appById(install.appId)?.kinds.includes("contacts")) return skipped;
  if (!contactsEnabled(install.settings?.enabledKinds)) return skipped;
  if (!(await ports.entitlements.contacts(install.userId))) return skipped;

  const provider = ports.contactsProviders.find((p) => p.appId === install.appId);
  if (!provider) return skipped;

  const access = await ports.access.access(install);
  if (!access) return skipped;

  const cursor = install.settings?.contactsSyncToken ?? null;
  let wasFull = !cursor;
  let result = cursor
    ? await provider.deltaContacts(access, cursor)
    : await provider.fullContacts(access);
  if (!result.ok && result.error.type === "cursorInvalid") {
    wasFull = true;
    result = await provider.fullContacts(access);
  }
  if (!result.ok) return skipped;

  if (wasFull) await ports.people.deleteContactProfilesByInstall(install.id);
  const profiles = toProfiles(result.value, install.userId, install.id);
  await ports.people.upsertContactProfiles(profiles);

  await ports.installs.save({
    ...install,
    settings: {
      ...install.settings,
      contactsSyncToken: result.value.nextSyncToken,
    },
  });
  return { status: "synced", upserted: profiles.length };
}
