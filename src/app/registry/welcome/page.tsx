import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Section, SectionHead } from "@/components/landing/section";
import { SiteFooter, SiteHeader } from "@/components/landing/site-chrome";
import registry from "@/registry/generated.json";
import { Landed } from "@/components/registry/landed";
import { TokenSetup } from "@/components/registry/token-setup";
import { currentToken, ensureLicensed } from "@/lib/registry-license";
import { stripe, stripeConfigured } from "@/lib/stripe";

export const metadata: Metadata = {
  title: "kloq — welcome",
  robots: { index: false },
};

const FILES = registry.items.find((i) => i.name === "kloq")!.files.length;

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
      <main className="flex flex-1 flex-col">
        <Section className="border-t-0">
          {token ? (
            <>
              <SectionHead
                index="01"
                label="welcome"
                title="The source is yours."
                lede="This is your registry token — it's also in your inbox. Three steps and components/kloq/ lands in your repo."
              />
              <div className="mt-12 grid items-stretch gap-10 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:gap-14">
                <div>
                  <TokenSetup token={token} />
                  <p className="mt-4 font-mono text-xs text-muted-foreground">
                    Lost it, or want a fresh one? Rotate any time at{" "}
                    <Link href="/registry/token" className="text-foreground underline decoration-border underline-offset-4 hover:decoration-foreground">
                      kloq.dev/registry/token
                    </Link>
                    .
                  </p>
                </div>
                <div className="max-lg:hidden">
                  <div className="flex h-full flex-col overflow-hidden rounded-xl border shadow-xs">
                    <Landed />
                  </div>
                  <p className="mt-4 font-mono text-xs text-muted-foreground">
                    as promised — accepted, on the calendar. {FILES} files under components/kloq/.
                  </p>
                </div>
              </div>
            </>
          ) : (
            <SectionHead
              index="01"
              label="welcome"
              title="Payment is still processing."
              lede="Refresh in a moment — your token will be here, and a copy lands in your inbox as soon as the payment settles."
            />
          )}
        </Section>
      </main>
      <SiteFooter />
    </div>
  );
}
