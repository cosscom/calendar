"use client";

/**
 * The browser half of Better Auth.
 *
 * `@/server/identity` is `server-only` and can never be imported here; this
 * module is the client's entire view of auth. It talks to the route handler at
 * `/api/auth/[...all]` over the default `basePath` (`/api/auth`), so no
 * `baseURL` is needed for a same-origin app — and hardcoding one would break
 * preview deployments.
 *
 * Note the calling convention, which is not the usual one: these methods
 * **resolve** with `{ data, error }` rather than throwing, so a `try/catch`
 * around them catches network faults only. Every caller checks `error`.
 */

import { createAuthClient } from "better-auth/react";

export const authClient = createAuthClient();

export const { signIn, signUp, signOut, useSession } = authClient;

/**
 * A failed call's error, flattened to the one string a form can render.
 *
 * Better Auth returns a `code` from a fixed vocabulary plus a human `message`;
 * both are optional. Only one code gets rewritten — everything else passes
 * through, because the server's own message is already user-presentable
 * ("User already exists. Use another email.") and inventing copy for codes we
 * have not seen would hide new failures behind a generic apology.
 *
 * `INVALID_EMAIL_OR_PASSWORD` earns the exception because its default wording
 * ("Invalid email or password") reads like a validation complaint about the
 * field rather than a statement about the account.
 */
export function authErrorMessage(error: {
  code?: string;
  message?: string;
  status?: number;
}): string {
  if (error.code === "INVALID_EMAIL_OR_PASSWORD") {
    return "That email and password don't match an account.";
  }
  return error.message ?? "Something went wrong. Please try again.";
}
