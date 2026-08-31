import type { Metadata } from "next";
import { Section, SectionHead } from "@/components/landing/section";
import { SiteFooter, SiteHeader } from "@/components/landing/site-chrome";
import { TokenSetup } from "@/components/registry/token-setup";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { currentToken, ensureLicensed } from "@/lib/registry-license";
import { parseLinkKey, tokenConfigured } from "@/lib/registry-token";
import { stripeConfigured } from "@/lib/stripe";
import { requestLink, rotate } from "./actions";

export const metadata: Metadata = {
  title: "kloq — your token",
  robots: { index: false },
};

function Ask({ sent, expired }: { sent: boolean; expired: boolean }) {
  return (
    <>
      <SectionHead
        index="01"
        label="your token"
        title="Get a sign-in link."
        lede="Enter the email you bought with and we'll send a link that shows your registry token — and lets you rotate it. The link expires in 30 minutes."
      />
      <div className="mt-12 max-w-md">
        {sent ? (
          <p role="status" className="rounded-xl border bg-card px-4 py-3 text-sm">
            If that email bought kloq Source, a link is on its way. It expires in 30 minutes.
          </p>
        ) : (
          <>
            {expired && (
              <p role="status" className="mb-4 rounded-xl border bg-card px-4 py-3 text-sm text-muted-foreground">
                That link has expired — ask for a fresh one.
              </p>
            )}
            <form action={requestLink} className="flex gap-2">
              <Input type="email" name="email" required placeholder="you@yourteam.dev" aria-label="Purchase email" />
              <Button type="submit">Send link</Button>
            </form>
          </>
        )}
      </div>
    </>
  );
}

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
        <Section className="border-t-0">
          {token && k ? (
            <>
              <SectionHead
                index="01"
                label="your token"
                title={rotated ? "Rotated. This is the new one." : "Here's your token."}
                lede={
                  rotated
                    ? "Every previously issued token just stopped working — update KLOQ_REGISTRY_TOKEN wherever it lives."
                    : "The same setup as day one. Rotating mints a new token and kills every old one."
                }
              />
              <div className="mt-12 max-w-2xl">
                <TokenSetup token={token} />
                <form action={rotate} className="mt-6">
                  <input type="hidden" name="k" value={k} />
                  <Button type="submit" variant="outline">
                    Rotate token
                  </Button>
                </form>
              </div>
            </>
          ) : (
            <Ask sent={Boolean(sent)} expired={Boolean(expired) || Boolean(k && !link)} />
          )}
        </Section>
      </main>
      <SiteFooter />
    </div>
  );
}
