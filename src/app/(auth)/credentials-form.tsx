"use client";

/**
 * The sign-in / sign-up form. One component for both, because they differ by
 * exactly one field and one endpoint, and two near-identical forms drift.
 *
 * It is a client component rather than a Server Action form: the credentials go
 * to Better Auth's own route handler, which sets the session cookie itself.
 * Wrapping that in an action would mean a second hop with nothing to do at the
 * far end of it.
 *
 * `router.replace` and NOT `router.push` + `router.refresh()`. The pairing is
 * tempting — the tree was rendered signed-out and a refresh re-renders it with
 * the new cookie — but it fires two overlapping renders of `/calendar`, and
 * that route provisions the user's first calendar on the way in. Two concurrent
 * first-runs both find no calendar and both create one. `replace` is enough on
 * its own: `/calendar` is dynamic, so the navigation always reaches the server,
 * and it also keeps the auth page out of the back stack.
 */

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { authErrorMessage, signIn, signUp } from "@/lib/auth-client";

/** Where a successful sign-in lands. */
const AFTER_AUTH = "/calendar";

/**
 * What a Better Auth client call resolves to. Declared rather than imported:
 * the package's inferred return type widens to `any` for these routes, and an
 * `any` flowing into the error branch is exactly the value we most need the
 * compiler to keep honest.
 */
type AuthResponse = {
  error?: { code?: string; message?: string; status?: number } | null;
};

export interface CredentialsFormProps {
  mode: "sign-in" | "sign-up";
  /** Rendered only when an OAuth client actually exists — see `google-enabled.ts`. */
  googleEnabled: boolean;
}

function GoogleMark() {
  return (
    <svg viewBox="0 0 18 18" aria-hidden className="size-4">
      <path
        fill="#4285F4"
        d="M17.64 9.2c0-.64-.06-1.25-.16-1.84H9v3.48h4.84a4.14 4.14 0 0 1-1.8 2.72v2.26h2.92c1.7-1.57 2.68-3.88 2.68-6.62Z"
      />
      <path
        fill="#34A853"
        d="M9 18c2.43 0 4.47-.8 5.96-2.18l-2.92-2.26c-.8.54-1.84.86-3.04.86-2.34 0-4.32-1.58-5.03-3.7H.96v2.33A9 9 0 0 0 9 18Z"
      />
      <path
        fill="#FBBC05"
        d="M3.97 10.72a5.4 5.4 0 0 1 0-3.44V4.95H.96a9 9 0 0 0 0 8.1l3.01-2.33Z"
      />
      <path
        fill="#EA4335"
        d="M9 3.58c1.32 0 2.5.46 3.44 1.35l2.58-2.58C13.46.9 11.43 0 9 0A9 9 0 0 0 .96 4.95l3.01 2.33C4.68 5.16 6.66 3.58 9 3.58Z"
      />
    </svg>
  );
}

export function CredentialsForm({ mode, googleEnabled }: CredentialsFormProps) {
  const router = useRouter();
  const signingUp = mode === "sign-up";

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setBusy(true);

    try {
      const result: AuthResponse = signingUp
        ? await signUp.email({ name: name.trim(), email, password })
        : await signIn.email({ email, password });

      // Better Auth resolves with `{ data, error }` rather than throwing, so a
      // failed password is a value here, not an exception.
      if (result?.error) {
        setError(authErrorMessage(result.error));
        return;
      }

      router.replace(AFTER_AUTH);
    } catch {
      setError("Couldn't reach the server. Check your connection and retry.");
    } finally {
      setBusy(false);
    }
  }

  async function onGoogle() {
    setError(null);
    setBusy(true);
    try {
      // A social sign-in navigates away; there is no success branch to handle.
      await signIn.social({ provider: "google", callbackURL: AFTER_AUTH });
    } catch {
      setError("Couldn't start Google sign-in.");
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1.5">
        <h1 className="font-heading text-2xl font-semibold tracking-tight">
          {signingUp ? "Create your calendar" : "Welcome back"}
        </h1>
        <p className="text-sm text-muted-foreground">
          {signingUp
            ? "One calendar, yours, working from the first minute. Connect Google later — or never."
            : "Sign in to pick up where your week left off."}
        </p>
      </div>

      {error ? (
        <Alert variant="error">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}

      <form className="flex flex-col gap-4" onSubmit={onSubmit} noValidate>
        {signingUp ? (
          <Field className="w-full">
            <FieldLabel htmlFor="name">Name</FieldLabel>
            <Input
              id="name"
              name="name"
              autoComplete="name"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ada Lovelace"
            />
          </Field>
        ) : null}

        <Field className="w-full">
          <FieldLabel htmlFor="email">Email</FieldLabel>
          <Input
            id="email"
            name="email"
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com"
          />
        </Field>

        <Field className="w-full">
          <FieldLabel htmlFor="password">Password</FieldLabel>
          <Input
            id="password"
            name="password"
            type="password"
            autoComplete={signingUp ? "new-password" : "current-password"}
            required
            minLength={8}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder={signingUp ? "At least 8 characters" : "••••••••"}
          />
        </Field>

        <Button type="submit" size="lg" disabled={busy} className="w-full">
          {busy ? <Spinner /> : null}
          {signingUp ? "Create account" : "Sign in"}
        </Button>
      </form>

      {googleEnabled ? (
        <>
          <div className="flex items-center gap-3 text-xs text-muted-foreground">
            <span className="h-px flex-1 bg-border" />
            or
            <span className="h-px flex-1 bg-border" />
          </div>
          <Button
            variant="outline"
            size="lg"
            disabled={busy}
            className="w-full"
            onClick={onGoogle}
          >
            <GoogleMark />
            Continue with Google
          </Button>
        </>
      ) : null}

      <p className="text-center text-sm text-muted-foreground">
        {signingUp ? "Already have an account? " : "New here? "}
        <Link
          href={signingUp ? "/sign-in" : "/sign-up"}
          className="font-medium text-foreground underline underline-offset-4"
        >
          {signingUp ? "Sign in" : "Create an account"}
        </Link>
      </p>
    </div>
  );
}
