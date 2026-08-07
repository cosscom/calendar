import "server-only";

import { and, eq } from "drizzle-orm";
import { headers } from "next/headers";

import { db } from "@/db/client";

import { auth } from "./auth";
import { account, user } from "./infra/schema";

/**
 * Public surface of the Identity & Access context.
 *
 * Import from `@/server/identity` — never from `./auth` — outside this
 * directory. `auth.ts` is the only `better-auth` import site in the app, and
 * keeping it behind this barrel is what makes that true rather than aspirational.
 */

export { auth } from "./auth";
export type { Auth, Session, User } from "./auth";

export type { AccessTokenPort } from "./access-token";
export { accessTokenPort } from "./access-token";

export type { EmailPort, EmailMessage } from "./email";

/**
 * The session for the current request, or `null` when signed out.
 * Server components, server actions and route handlers only.
 */
export async function getSession() {
  return auth.api.getSession({ headers: await headers() });
}

/** The signed-in user, or `null`. Convenience over `getSession()`. */
export async function currentUser() {
  const session = await getSession();
  return session?.user ?? null;
}

/**
 * The signed-in user, or throw. For code paths already behind an auth guard,
 * where "signed out" is a bug rather than a case to render.
 */
export async function requireUser() {
  const user = await currentUser();
  if (!user) throw new Error("Not authenticated");
  return user;
}

/**
 * The user's linked accounts for one provider, labeled for the connect UI.
 * The label comes from the id token's email claim when there is one.
 */
export async function listProviderAccounts(
  userId: string,
  provider: string,
): Promise<Array<{ id: string; label: string }>> {
  const rows = await db
    .select({ id: account.id, idToken: account.idToken })
    .from(account)
    .where(and(eq(account.userId, userId), eq(account.providerId, provider)));

  return rows.map((row) => ({
    id: row.id,
    label: emailFromIdToken(row.idToken) ?? provider,
  }));
}

/**
 * Every address that is "the user": the login email plus each provider
 * account's id-token email. Normalized (trim + lowercase), deduped.
 */
export async function listUserEmails(userId: string): Promise<string[]> {
  const emails = new Set<string>();

  const [row] = await db
    .select({ email: user.email })
    .from(user)
    .where(eq(user.id, userId))
    .limit(1);
  if (row?.email) emails.add(row.email.trim().toLowerCase());

  const accounts = await db
    .select({ idToken: account.idToken })
    .from(account)
    .where(eq(account.userId, userId));
  for (const a of accounts) {
    const email = emailFromIdToken(a.idToken);
    if (email) emails.add(email.trim().toLowerCase());
  }

  return [...emails];
}

function emailFromIdToken(idToken: string | null): string | null {
  if (!idToken) return null;
  try {
    const payload = idToken.split(".")[1];
    const claims = JSON.parse(Buffer.from(payload, "base64url").toString());
    return typeof claims.email === "string" ? claims.email : null;
  } catch {
    return null;
  }
}
