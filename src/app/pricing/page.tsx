import type { Metadata } from "next";
import Link from "next/link";
import { Check } from "lucide-react";
import { getSession } from "@/server/identity";
import { currentPlan, isBillingConfigured, type Plan } from "@/server/billing";
import { asUserId } from "@/server/shared";
import { Button } from "@/components/ui/button";
import { SiteHeader, SiteFooter } from "@/components/landing/site-chrome";
import { CodeCard } from "@/components/landing/code-card";
import { REGISTRY_ITEMS } from "@/registry/manifest";
import { CheckoutButtons, LifetimeCheckoutButton, ManageBillingButton } from "./pro-buttons";

export const metadata: Metadata = {
  title: "kloq — pricing",
  description:
    "One plan, every feature, zero dollars. kloq is free while it finds its feet.",
};

const FREE_FEATURES = [
  "The full calendar app",
  "One connected Google account",
  "Every view, every spring",
  "Quick add in plain English",
  "⌘K command palette",
  "Timezones in the gutter",
  "14 themes, light and dark",
];

const FAQ = [
  {
    q: "What's the catch?",
    a: "It's scheduled for never. We're building the calendar we want to use; charging for it comes after it's undeniable.",
  },
  {
    q: "Will Free get worse when Pro ships?",
    a: "No. The plan you're on today is the plan you keep — Pro will be for things that don't exist yet.",
  },
  {
    q: "Do I own the component?",
    a: "Yes — the registry copies the full source into your repo. It's your code from the moment it lands; lapsing only stops new installs, never what you have.",
  },
];

const PRO_FEATURES = [
  "Every calendar account you own",
  "Contacts — every meeting, one page per person (beta)",
  "Notes, imported from Granola & friends (soon)",
  "Outlook & Microsoft 365 (soon)",
  "Definitely still springs",
];

export default async function PricingPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const session = await getSession();
  const signedIn = session !== null;
  const configured = isBillingConfigured();
  const plan: Plan =
    configured && session
      ? await currentPlan(asUserId(session.user.id))
      : "free";
  const welcome = (await searchParams).welcome === "1" && plan !== "free";

  return (
    <div className="flex flex-1 flex-col">
      <SiteHeader signedIn={signedIn} />

      <main className="flex flex-1 flex-col">
        <section className="pt-16 sm:pt-24">
          <div className="mx-auto flex max-w-3xl flex-col items-center px-6 text-center">
            <p className="landing-rise rounded-full border bg-card px-3 py-1 text-sm text-muted-foreground shadow-xs">
              {welcome ? "Welcome to Pro." : "Pricing"}
            </p>
            <h1 className="landing-rise mt-6 font-heading text-5xl font-semibold tracking-tight text-balance [animation-delay:80ms] sm:text-6xl">
              Free, on repeat.
            </h1>
            <p className="landing-rise mt-6 max-w-xl text-pretty text-lg text-muted-foreground [animation-delay:160ms]">
              One plan, every feature, zero dollars. kloq is free while it
              finds its feet — no card, no trial clock, no surprise invoice
              lurking in week view.
            </p>
          </div>

          <div className="landing-rise mx-auto mt-14 grid w-full max-w-3xl gap-6 px-6 [animation-delay:240ms] sm:grid-cols-2">
            {/* the plan */}
            <div className="flex flex-col rounded-2xl border bg-card p-6 shadow-lg">
              <div className="flex items-center justify-between">
                <h2 className="font-heading text-lg font-semibold">Free</h2>
                <span className="rounded-full bg-emerald-500/12 px-2.5 py-0.5 text-xs font-medium text-emerald-700 dark:bg-emerald-400/16 dark:text-emerald-300">
                  Everyone&apos;s plan
                </span>
              </div>
              <p className="mt-4">
                <span className="font-heading text-5xl font-semibold tracking-tight tabular-nums">
                  $0
                </span>
                <span className="text-base text-muted-foreground sm:text-sm">
                  {" "}
                  / month · repeats forever
                </span>
              </p>
              <ul role="list" className="mt-6 flex flex-1 flex-col gap-2.5">
                {FREE_FEATURES.map((f) => (
                  <li key={f} className="flex items-center gap-2.5 text-base sm:text-sm">
                    <Check
                      aria-hidden
                      className="size-4 shrink-0 text-emerald-600 dark:text-emerald-400"
                    />
                    {f}
                  </li>
                ))}
              </ul>
              <Button className="mt-6 w-full" render={<Link href={signedIn ? "/calendar" : "/sign-up"} />}>
                {signedIn ? "Open my calendar" : "Get started"}
              </Button>
              <p className="mt-3 text-center text-sm text-muted-foreground">
                Or{" "}
                <Link
                  href="/demo"
                  className="font-medium text-foreground underline-offset-4 hover:underline"
                >
                  try the demo
                </Link>{" "}
                — that one skips the sign-up too.
              </p>
            </div>

            {/* Pro: purchasable when Stripe is configured, penciled in otherwise */}
            {configured && plan !== "free" ? (
              <div className="flex flex-col rounded-2xl border bg-card p-6 shadow-lg">
                <div className="flex items-center justify-between">
                  <h2 className="font-heading text-lg font-semibold">Pro</h2>
                  <span className="rounded-full bg-violet-500/12 px-2.5 py-0.5 text-xs font-medium text-violet-700 dark:bg-violet-400/16 dark:text-violet-300">
                    Your plan
                  </span>
                </div>
                <p className="mt-4">
                  <span className="font-heading text-5xl font-semibold tracking-tight tabular-nums">
                    {plan === "lifetime" ? "$129" : "$8"}
                  </span>
                  <span className="text-base text-muted-foreground sm:text-sm">
                    {" "}
                    {plan === "lifetime" ? "once · founders' lifetime" : "/ month"}
                  </span>
                </p>
                <ul role="list" className="mt-6 flex flex-1 flex-col gap-2.5">
                  {PRO_FEATURES.map((f) => (
                    <li key={f} className="flex items-center gap-2.5 text-base sm:text-sm">
                      <Check
                        aria-hidden
                        className="size-4 shrink-0 text-violet-600 dark:text-violet-400"
                      />
                      {f}
                    </li>
                  ))}
                </ul>
                <p className="mt-6 text-pretty text-base text-muted-foreground sm:text-sm">
                  You&apos;re on Pro — thanks for believing early.
                </p>
                {plan !== "lifetime" && (
                  <div className="mt-3">
                    <ManageBillingButton />
                  </div>
                )}
              </div>
            ) : configured ? (
              <div className="flex flex-col rounded-2xl border bg-card p-6 shadow-lg">
                <div className="flex items-center justify-between">
                  <h2 className="font-heading text-lg font-semibold">Pro</h2>
                  <span className="rounded-full bg-violet-500/12 px-2.5 py-0.5 text-xs font-medium text-violet-700 dark:bg-violet-400/16 dark:text-violet-300">
                    Now booking
                  </span>
                </div>
                <p className="mt-4">
                  <span className="font-heading text-5xl font-semibold tracking-tight tabular-nums">
                    $8
                  </span>
                  <span className="text-base text-muted-foreground sm:text-sm">
                    {" "}
                    / month · Free stays free
                  </span>
                </p>
                <ul role="list" className="mt-6 flex flex-1 flex-col gap-2.5">
                  {PRO_FEATURES.map((f) => (
                    <li key={f} className="flex items-center gap-2.5 text-base sm:text-sm">
                      <Check
                        aria-hidden
                        className="size-4 shrink-0 text-violet-600 dark:text-violet-400"
                      />
                      {f}
                    </li>
                  ))}
                </ul>
                <div className="mt-6">
                  <CheckoutButtons signedIn={signedIn} />
                </div>
              </div>
            ) : (
            <div className="flex flex-col rounded-2xl border border-dashed border-muted-foreground/40 p-6 text-muted-foreground">
              <div className="flex items-center justify-between">
                <h2 className="font-heading text-lg font-semibold">Pro</h2>
                <span className="rounded-full border border-dashed border-muted-foreground/40 px-2.5 py-0.5 text-xs font-medium">
                  Not yet scheduled
                </span>
              </div>
              <p className="mt-4">
                <span className="font-heading text-5xl font-semibold tracking-tight">
                  ≈$8
                </span>
                <span className="text-base sm:text-sm"> / month · penciled in</span>
              </p>
              <ul role="list" className="mt-6 flex flex-1 flex-col gap-2.5 text-base sm:text-sm">
                {[
                  "Every calendar account you own",
                  "Outlook & Microsoft 365",
                  "Contacts — every meeting, one page per person",
                  "Notes, imported from Granola & friends",
                  "Definitely still springs",
                ].map((f) => (
                  <li key={f} className="flex items-center gap-2.5">
                    <span
                      aria-hidden
                      className="size-4 shrink-0 rounded-full border border-dashed border-muted-foreground/40"
                    />
                    {f}
                  </li>
                ))}
              </ul>
              <p className="mt-6 text-pretty text-base sm:text-sm">
                Pro is for things that don&apos;t exist yet. When they do,
                Free keeps everything it has — and the first believers get a
                founders&apos; lifetime deal.
              </p>
              <p className="mt-3 text-xs">
                Penciled in by us · confirmation pending
              </p>
            </div>
            )}
          </div>
        </section>

        {/* One-time payment + the registry */}
        <section className="py-24 sm:py-32">
          <div className="mx-auto grid max-w-6xl items-center gap-10 px-6 lg:grid-cols-2 lg:gap-16">
            <div>
              <h2 className="max-w-[20ch] font-heading text-3xl font-semibold tracking-tight text-balance sm:text-4xl">
                Or pay once, own the source.
              </h2>
              <p className="mt-4 max-w-xl text-pretty text-lg text-muted-foreground">
                The component isn&apos;t on npm. The whole calendar ships
                through our shadcn registry as source copied into your repo —
                engine, views, themes, design mode, springs included. One
                payment, a registry token, one CLI command.
              </p>
              <ul role="list" className="mt-6 flex flex-col gap-2.5">
                {[
                  "The full library, landing in your codebase as code you own",
                  "Every add-on block, current and future",
                  "Tokens you can rotate and revoke from Settings",
                  "Whatever you've installed is yours forever",
                ].map((f) => (
                  <li key={f} className="flex items-center gap-2.5 text-base sm:text-sm">
                    <Check
                      aria-hidden
                      className="size-4 shrink-0 text-violet-600 dark:text-violet-400"
                    />
                    {f}
                  </li>
                ))}
              </ul>
              <div className="mt-8 flex flex-wrap items-center gap-4">
                {configured ? (
                  <LifetimeCheckoutButton signedIn={signedIn} />
                ) : (
                  <Button render={<Link href="/docs/registry" />}>
                    Read how the registry works
                  </Button>
                )}
                <Link
                  href="/docs/registry"
                  className="text-sm font-medium text-foreground underline-offset-4 hover:underline"
                >
                  Registry docs →
                </Link>
              </div>
            </div>

            {/* the mini registry */}
            <div className="flex flex-col gap-4">
              <div className="overflow-hidden rounded-2xl border bg-card shadow-lg">
                <div className="flex items-center justify-between border-b px-4 py-2.5">
                  <span className="font-mono text-xs text-muted-foreground">
                    kloq.dev/r/registry.json
                  </span>
                  <span className="rounded-full bg-violet-500/12 px-2.5 py-0.5 text-xs font-medium text-violet-700 dark:bg-violet-400/16 dark:text-violet-300">
                    pro
                  </span>
                </div>
                <ul role="list" className="divide-y">
                  {REGISTRY_ITEMS.map((item) => (
                    <li key={item.name} className="flex items-baseline gap-3 px-4 py-3">
                      <code className="shrink-0 font-mono text-sm font-medium">
                        @kloq/{item.name}
                      </code>
                      <span className="min-w-0 truncate text-sm text-muted-foreground">
                        {item.description}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
              <CodeCard title="terminal">
                {`$ npx shadcn@latest add @kloq/kloq`}
              </CodeCard>
            </div>
          </div>
        </section>

        {/* FAQ */}
        <section className="border-t bg-muted/30 py-24 sm:py-32">
          <div className="mx-auto max-w-6xl px-6">
            <h2 className="max-w-[20ch] font-heading text-3xl font-semibold tracking-tight text-balance sm:text-4xl">
              Fine print, large type.
            </h2>
            <dl className="mt-12 grid gap-x-6 gap-y-10 sm:grid-cols-3">
              {FAQ.map(({ q, a }) => (
                <div key={q}>
                  <dt className="font-medium">{q}</dt>
                  <dd className="mt-2 text-pretty text-base text-muted-foreground sm:text-sm">
                    {a}
                  </dd>
                </div>
              ))}
            </dl>
          </div>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}
