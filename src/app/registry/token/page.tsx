import type { Metadata } from "next";
import { SiteFooter, SiteHeader } from "@/components/landing/site-chrome";
import { TokenAsk, TokenReady } from "@/components/registry/views";
import { currentToken, ensureLicensed } from "@/lib/registry-license";
import { parseLinkKey, tokenConfigured } from "@/lib/registry-token";
import { stripeConfigured } from "@/lib/stripe";
import { requestLink, rotate } from "./actions";

export const metadata: Metadata = {
  title: "kloq — your token",
  robots: { index: false },
};

export default async function TokenPage({
  searchParams,
}: {
  searchParams: Promise<{ k?: string; sent?: string; expired?: string; rotated?: string }>;
}) {
  const { k, sent, expired, rotated } = await searchParams;
  const configured = stripeConfigured() && tokenConfigured();
  const link = configured && k ? parseLinkKey(k) : null;
  const token = link ? currentToken(await ensureLicensed(link.customerId)) : null;

  return (
    <div className="flex flex-1 flex-col">
      <SiteHeader />
      <main className="flex flex-1 flex-col">
        {token && k ? (
          <TokenReady token={token} rotated={Boolean(rotated)} rotate={rotate.bind(null, k)} />
        ) : (
          <TokenAsk request={requestLink} sent={Boolean(sent)} expired={Boolean(expired) || Boolean(k && !link)} />
        )}
      </main>
      <SiteFooter />
    </div>
  );
}
