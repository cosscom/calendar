import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { SiteFooter, SiteHeader } from "@/components/landing/site-chrome";
import { WelcomePending, WelcomeReady } from "@/components/registry/views";
import { currentToken, ensureLicensed } from "@/lib/registry-license";
import { stripe, stripeConfigured } from "@/lib/stripe";

export const metadata: Metadata = {
  title: "kloq — welcome",
  robots: { index: false },
};

export default async function Welcome({
  searchParams,
}: {
  searchParams: Promise<{ session_id?: string }>;
}) {
  const { session_id } = await searchParams;
  if (!session_id || !stripeConfigured()) redirect("/pricing");

  const session = await stripe().checkout.sessions.retrieve(session_id).catch(() => null);
  const customerId = typeof session?.customer === "string" ? session.customer : session?.customer?.id;
  if (!session || !customerId) redirect("/pricing");

  const paid = session.payment_status !== "unpaid";
  const token = paid ? currentToken(await ensureLicensed(customerId)) : null;

  return (
    <div className="flex flex-1 flex-col">
      <SiteHeader />
      <main className="flex flex-1 flex-col">{token ? <WelcomeReady token={token} /> : <WelcomePending />}</main>
      <SiteFooter />
    </div>
  );
}
