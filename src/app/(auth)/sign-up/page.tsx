import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { getSession } from "@/server/identity";

import { CredentialsForm } from "../credentials-form";
import { googleSignInEnabled } from "../google-enabled";

export const metadata: Metadata = { title: "Create an account — kloq" };

export default async function SignUpPage() {
  if (await getSession()) redirect("/calendar");

  return <CredentialsForm mode="sign-up" googleEnabled={googleSignInEnabled()} />;
}
