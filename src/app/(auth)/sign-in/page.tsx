import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { getSession } from "@/server/identity";

import { CredentialsForm } from "../credentials-form";
import { googleSignInEnabled } from "../google-enabled";

export const metadata: Metadata = { title: "Sign in — kloq" };

export default async function SignInPage() {
  // Reading the session makes this route dynamic, which is what it should be:
  // an auth page cached across users is a bug with a very bad blast radius.
  if (await getSession()) redirect("/calendar");

  return <CredentialsForm mode="sign-in" googleEnabled={googleSignInEnabled()} />;
}
