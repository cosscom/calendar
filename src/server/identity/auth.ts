import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import type { SocialProviders } from "better-auth/social-providers";

import { db } from "@/db/client";

import { emailPort } from "./email";
import * as schema from "./infra/schema";

/**
 * Better Auth configuration — **the only module in the app that imports
 * `better-auth`.** Everything outside `identity` goes through
 * `@/server/identity`'s public surface.
 *
 * See PLAN.app.md: login and calendar-connect are separate grants. The Google
 * provider here requests basic scopes only, so the login wall never shows a
 * calendar consent screen. Calendar scopes are requested later via
 * `linkSocial` (milestone 3).
 */

/**
 * Google is optional. No OAuth client exists yet, and one may never exist on a
 * given dev machine — an unset `GOOGLE_CLIENT_ID` must degrade to "no Google
 * button", never to a boot crash.
 */
function googleProvider(): Pick<SocialProviders, "google"> | Record<string, never> {
  const clientId = process.env.GOOGLE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET;

  if (!clientId || !clientSecret) {
    if (process.env.NODE_ENV !== "production") {
      console.info(
        "[identity] GOOGLE_CLIENT_ID/SECRET unset — Google sign-in is disabled.",
      );
    }
    return {};
  }

  return {
    google: {
      clientId,
      clientSecret,
      // Login-time scopes only. Calendar scopes belong to the connect flow
      // (`linkSocial` passes them per-request).
      scope: ["openid", "email", "profile"],
      // A refresh token only arrives on first consent with these set; sync
      // cannot run without one.
      accessType: "offline",
      prompt: "consent",
    },
  };
}

/**
 * Trust the www/apex twin of the base URL. Better Auth's CSRF check rejects
 * any cookie-bearing POST whose Origin isn't trusted, and "the env var says
 * apex while the site serves www" would otherwise 403 everything after the
 * first request.
 */
function trustedOrigins(): string[] | undefined {
  const base = process.env.BETTER_AUTH_URL;
  if (!base) return undefined;
  try {
    const url = new URL(base);
    const twin = url.hostname.startsWith("www.")
      ? url.hostname.slice(4)
      : `www.${url.hostname}`;
    return [base, `${url.protocol}//${twin}`];
  } catch {
    return undefined;
  }
}

export const auth = betterAuth({
  appName: "kloq",
  baseURL: process.env.BETTER_AUTH_URL,
  secret: process.env.BETTER_AUTH_SECRET,
  trustedOrigins: trustedOrigins(),

  database: drizzleAdapter(db, {
    provider: "pg",
    schema,
  }),

  emailAndPassword: {
    enabled: true,
    // Verification is on the honour system until Resend lands; a user who
    // can't receive mail must still be able to use the product locally.
    requireEmailVerification: false,
    autoSignIn: true,
    async sendResetPassword({ user, url }) {
      await emailPort.send({
        to: user.email,
        subject: "Reset your kloq password",
        text: `Reset your password: ${url}`,
      });
    },
  },

  emailVerification: {
    sendOnSignUp: true,
    autoSignInAfterVerification: true,
    async sendVerificationEmail({ user, url }) {
      await emailPort.send({
        to: user.email,
        subject: "Verify your kloq email",
        text: `Verify your email: ${url}`,
      });
    },
  },

  socialProviders: googleProvider(),

  account: {
    // Encrypt provider tokens at rest (AES via BETTER_AUTH_SECRET). Legacy
    // plaintext rows still read: decrypt falls through on unencrypted values.
    encryptOAuthTokens: true,
    accountLinking: {
      // A user who signed up with email/password and then connects Google
      // should end up with one account, not two.
      enabled: true,
      trustedProviders: ["google"],
      // The Google account being connected for calendars need not share the
      // kloq login email.
      allowDifferentEmails: true,
    },
  },

  // Must stay last: it copies Set-Cookie out of the handler response so
  // server actions and route handlers both get session cookies.
  plugins: [nextCookies()],
});

export type Auth = typeof auth;
export type Session = Auth["$Infer"]["Session"];
export type User = Session["user"];
