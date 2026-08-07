import "server-only";

import { headers } from "next/headers";

import { auth } from "./auth";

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
export { notImplementedAccessTokenPort } from "./access-token";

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
