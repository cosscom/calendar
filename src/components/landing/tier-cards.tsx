import Link from "next/link";
import { Button } from "@/components/ui/button";
import { PRICE, TIERS } from "./tiers";
import { sourceCta } from "@/flags";

/** npm beside Source. Pass `sourceHref` to pin the paid link (pricing → checkout); otherwise the flag decides — and on the waitlist both cards lose their price and point at it. */
export async function TierCards({ freeHref, sourceHref }: { freeHref: string; sourceHref?: string }) {
  const cta = await sourceCta();
  const selling = cta.tiers || Boolean(sourceHref);
  const point = (pt: string, dot: string) => (
    <li key={pt} className="flex gap-2.5">
      <span aria-hidden className={`mt-2 size-1.5 shrink-0 rounded-full ${dot}`} />
      <span>{pt}</span>
    </li>
  );
  return (
    <div className="grid divide-y overflow-hidden rounded-xl border bg-card shadow-xs md:grid-cols-2 md:divide-x md:divide-y-0">
      <div className="flex flex-col p-6 sm:p-8">
        {selling && <p className="font-mono text-xs text-muted-foreground">{TIERS.free.tag}</p>}
        <h3 className="mt-2 font-heading text-2xl font-semibold tracking-tight">{TIERS.free.name}</h3>
        <p className="mt-2 text-pretty text-sm text-muted-foreground">{TIERS.free.blurb}</p>
        <ul className="mt-5 flex flex-col gap-2 text-sm">{TIERS.free.points.map((pt) => point(pt, "bg-foreground/40"))}</ul>
        <div className="mt-auto flex items-center justify-between gap-4 pt-6">
          <Button variant="outline" render={<Link href={selling ? freeHref : cta.href} />}>
            {selling ? TIERS.free.cta : cta.label}
          </Button>
          {selling && <span className="font-mono text-xs text-muted-foreground">$0</span>}
        </div>
      </div>
      <div className="flex flex-col bg-foreground p-6 text-background sm:p-8">
        {selling && (
          <p className="flex items-center gap-2 font-mono text-xs text-background/70">
            {TIERS.source.tag}
            <span className="size-1.5 rounded-full bg-red-500" />
          </p>
        )}
        <h3 className="mt-2 font-heading text-2xl font-semibold tracking-tight">{TIERS.source.name}</h3>
        <p className="mt-2 text-pretty text-sm text-background/70">{TIERS.source.blurb}</p>
        <ul className="mt-5 flex flex-col gap-2 text-sm">{TIERS.source.points.map((pt) => point(pt, "bg-background/50"))}</ul>
        <div className="mt-auto flex items-center justify-between gap-4 pt-6">
          <Button render={<Link href={sourceHref ?? cta.href} />} className="border-background bg-background text-foreground shadow-none hover:bg-background/90">
            {sourceHref ? TIERS.source.cta : cta.label}
          </Button>
          {selling && (
            <span className="font-mono text-xs text-background/70 tabular-nums">
              {PRICE.currency}
              {PRICE.amount} · {PRICE.cadence} · {PRICE.scope}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
