import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardTitle } from "@/components/ui/card";
import { sourceCta } from "@/flags";
import { cn } from "@/lib/utils";
import { PRICE, TIERS } from "./tiers";

function Points({ points, dot }: { points: readonly string[]; dot: string }) {
  return (
    <ul className="mt-5 flex flex-col gap-2 text-sm">
      {points.map((pt) => (
        <li key={pt} className="flex gap-2.5">
          <span aria-hidden className={cn("mt-2 size-1.5 shrink-0 rounded-full", dot)} />
          <span>{pt}</span>
        </li>
      ))}
    </ul>
  );
}

/** npm beside Source. `sourceHref` pins the paid link (pricing → checkout). On the waitlist the cards carry no price and no action: the section's own CTA does. */
export async function TierCards({ freeHref, sourceHref }: { freeHref: string; sourceHref?: string }) {
  const cta = await sourceCta();
  const selling = cta.tiers || Boolean(sourceHref);
  return (
    <Card className="grid divide-y overflow-clip md:grid-cols-2 md:divide-x md:divide-y-0">
      <div className="flex flex-col p-6 sm:p-8">
        {selling && <p className="mb-2 font-mono text-xs text-muted-foreground">{TIERS.free.tag}</p>}
        <CardTitle render={<h3 />}>{TIERS.free.name}</CardTitle>
        <CardDescription className="mt-2 text-pretty">{TIERS.free.blurb}</CardDescription>
        <Points points={TIERS.free.points} dot="bg-muted-foreground" />
        {selling && (
          <div className="mt-auto flex items-center justify-between gap-4 pt-6">
            <Button variant="outline" render={<Link href={freeHref} />}>
              {TIERS.free.cta}
            </Button>
            <span className="font-mono text-xs text-muted-foreground">$0</span>
          </div>
        )}
      </div>
      {/* a dark island in both schemes, on the page's own dark tokens */}
      <div className="dark flex">
        <div data-kloq-root className="flex flex-1 flex-col bg-background p-6 text-foreground sm:p-8">
          {selling && (
            <p className="mb-2 flex items-center gap-2 font-mono text-xs text-muted-foreground">
              {TIERS.source.tag}
              <span aria-hidden className="size-1.5 rounded-full bg-brand" />
            </p>
          )}
          <CardTitle render={<h3 />}>{TIERS.source.name}</CardTitle>
          <CardDescription className="mt-2 text-pretty">{TIERS.source.blurb}</CardDescription>
          <Points points={TIERS.source.points} dot="bg-muted-foreground" />
          {selling && (
            <div className="mt-auto flex flex-wrap items-center justify-between gap-x-4 gap-y-2 pt-6">
              {/* checkout is an API route that redirects to Stripe: a plain anchor, never a soft navigation */}
              <Button render={sourceHref ? <a href={sourceHref} /> : <Link href={cta.href} />}>
                {sourceHref ? TIERS.source.cta : cta.label}
              </Button>
              <span className="font-mono text-xs text-muted-foreground tabular-nums">
                {PRICE.currency}
                {PRICE.amount} · {PRICE.cadence} · {PRICE.scope}
              </span>
            </div>
          )}
        </div>
      </div>
    </Card>
  );
}
