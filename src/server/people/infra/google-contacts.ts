/**
 * Google People API adapter — the contacts arm of the "google" app.
 * `people/me/connections` with sync tokens; a 400 EXPIRED_SYNC_TOKEN (or 410)
 * means Google dropped the cursor and the sweep full-syncs again.
 */

import type { Access } from "@/server/apps/application/ports";

import type {
  ContactRecord,
  ContactsPage,
  ContactsProviderPort,
  ContactsSyncFailure,
} from "../application/ports";

const API = "https://people.googleapis.com/v1/people/me/connections";
const PERSON_FIELDS = "names,emailAddresses,photos";
const PAGE_SIZE = 1000;

type Result<T> = { ok: true; value: T } | { ok: false; error: ContactsSyncFailure };
const ok = <T>(value: T): Result<T> => ({ ok: true, value });
const err = <T>(error: ContactsSyncFailure): Result<T> => ({ ok: false, error });

interface GooglePerson {
  resourceName?: string;
  metadata?: { deleted?: boolean };
  names?: Array<{ displayName?: string; metadata?: { primary?: boolean } }>;
  emailAddresses?: Array<{ value?: string }>;
  photos?: Array<{ url?: string; default?: boolean; metadata?: { primary?: boolean } }>;
}

interface ConnectionsResponse {
  connections?: GooglePerson[];
  nextPageToken?: string;
  nextSyncToken?: string;
}

const normalizeEmail = (raw: string): string => raw.trim().toLowerCase();

function toRecord(person: GooglePerson): ContactRecord | null {
  if (person.metadata?.deleted) return null;
  const emails = [
    ...new Set(
      (person.emailAddresses ?? [])
        .map((e) => e.value)
        .filter((v): v is string => Boolean(v))
        .map(normalizeEmail),
    ),
  ];
  if (emails.length === 0) return null;
  const name =
    person.names?.find((n) => n.metadata?.primary)?.displayName ??
    person.names?.[0]?.displayName ??
    null;
  const photo =
    person.photos?.find((p) => !p.default && p.url)?.url ?? null;
  return { emails, displayName: name, photoUrl: photo };
}

async function fetchAll(
  token: string,
  syncToken: string | null,
): Promise<Result<ContactsPage>> {
  const contacts: ContactRecord[] = [];
  let pageToken: string | undefined;
  let nextSyncToken: string | undefined;

  do {
    const url = new URL(API);
    url.searchParams.set("personFields", PERSON_FIELDS);
    url.searchParams.set("pageSize", String(PAGE_SIZE));
    url.searchParams.set("requestSyncToken", "true");
    if (syncToken) url.searchParams.set("syncToken", syncToken);
    if (pageToken) url.searchParams.set("pageToken", pageToken);

    let response: Response;
    try {
      response = await fetch(url, {
        headers: { Authorization: `Bearer ${token}` },
      });
    } catch (cause) {
      return err({
        type: "unavailable",
        message: cause instanceof Error ? cause.message : "fetch failed",
      });
    }

    if (!response.ok) {
      const body = await response.text().catch(() => "");
      if (response.status === 410 || body.includes("EXPIRED_SYNC_TOKEN"))
        return err({ type: "cursorInvalid", message: "sync token expired" });
      if (response.status === 401 || response.status === 403)
        return err({
          type: "unauthorized",
          message: `Google People returned ${response.status}`,
        });
      return err({
        type: "unavailable",
        message: `Google People returned ${response.status}`,
      });
    }

    const page = (await response.json()) as ConnectionsResponse;
    for (const person of page.connections ?? []) {
      const record = toRecord(person);
      if (record) contacts.push(record);
    }
    pageToken = page.nextPageToken;
    if (page.nextSyncToken) nextSyncToken = page.nextSyncToken;
  } while (pageToken);

  if (!nextSyncToken)
    return err({ type: "unavailable", message: "no sync token returned" });
  return ok({ contacts, nextSyncToken });
}

export class GoogleContactsAdapter implements ContactsProviderPort {
  readonly appId = "google";

  async fullContacts(access: Access): Promise<Result<ContactsPage>> {
    if (access.kind !== "bearer")
      return err({ type: "unauthorized", message: "no bearer access" });
    return fetchAll(access.token, null);
  }

  async deltaContacts(
    access: Access,
    syncToken: string,
  ): Promise<Result<ContactsPage>> {
    if (access.kind !== "bearer")
      return err({ type: "unauthorized", message: "no bearer access" });
    return fetchAll(access.token, syncToken);
  }
}
