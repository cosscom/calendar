import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PlanCopy } from "@/components/landing/plan-copy";
import { Reveal } from "@/components/landing/reveal";
import { Row, Section, SectionHead, Sheet } from "@/components/landing/section";
import { SiteFooter, SiteHeader } from "@/components/landing/site-chrome";
import { CHECKED, COMPETITORS } from "@/lib/compare";
import { abs, canonical } from "@/lib/site";

const TITLE = "kloq compared — FullCalendar, react-big-calendar and Schedule-X";
const DESCRIPTION =
  "Three honest comparisons against the React calendars developers actually shortlist, with the rows kloq loses left in and every number sourced.";

export const metadata: Metadata = {
  title: { absolute: TITLE },
  description: DESCRIPTION,
  alternates: canonical("/compare"),
  openGraph: { title: TITLE, description: DESCRIPTION, url: abs("/compare") },
  twitter: { card: "summary_large_image", title: TITLE, description: DESCRIPTION },
};

export default function Compare() {
  return (
    <div className="flex flex-1 flex-col">
      <SiteHeader />

      <main className="flex flex-1 flex-col">
        <section className="mt-8 sm:mt-12">
          <Sheet>
            <Row>
              <p className="landing-rise flex flex-wrap items-center gap-x-2 py-3 font-mono text-xs text-muted-foreground">
                <span>compare</span>
                <span aria-hidden>·</span>
                <span>three libraries</span>
                <span aria-hidden>·</span>
                <span className="text-foreground">checked {CHECKED}</span>
              </p>
            </Row>
            <Row>
              <h1 className="landing-rise py-5 font-heading text-[clamp(2rem,4.5vw,3.75rem)] font-semibold leading-[1.02] tracking-[-0.03em] text-balance [animation-delay:80ms] sm:py-7">
                We left the losses in.
              </h1>
            </Row>
            <Row flush inner="grid divide-y xl:grid-cols-[minmax(0,1fr)_minmax(0,24rem)] xl:divide-x xl:divide-y-0">
              <p className="landing-rise max-w-3xl px-6 py-6 text-pretty text-lg text-muted-foreground [animation-delay:160ms]">
                Every comparison page on the internet is written by one of the two products.
                So here is ours, with the same rule applied to all three: every number is
                read from npm or the other project&rsquo;s own pricing page, every page opens
                with the cases where you should install theirs instead, and kloq is
                version&nbsp;0.1.0 in public on each of them.
              </p>
              <p className="landing-rise px-6 py-6 text-pretty text-sm text-muted-foreground [animation-delay:200ms]">
                If a number here has moved since {CHECKED}, the table is wrong. The sources
                are linked at the foot of every page so you can catch us at it.
              </p>
            </Row>
          </Sheet>
        </section>

        <Section>
          <Reveal>
            <SectionHead
              index="01"
              label="the three"
              title="The libraries you are actually choosing between."
              lede="Picked because these are the ones a developer shortlists against an open-source React calendar — not because they are the easiest to beat."
            />
          </Reveal>
          <div className="mt-12 grid gap-px overflow-hidden rounded-xl border bg-border lg:grid-cols-3">
            {COMPETITORS.map((c, i) => (
              <Reveal key={c.slug} delay={i * 70}>
                <Link
                  href={`/compare/${c.slug}`}
                  className="group flex h-full flex-col gap-4 bg-card p-6 transition-colors hover:bg-accent/40"
                >
                  <p className="font-mono text-xs text-muted-foreground">
                    {c.pkg} <span className="tabular-nums">v{c.version}</span>
                  </p>
                  <h2 className="font-heading text-2xl font-semibold tracking-tight text-balance">
                    kloq vs {c.name}
                  </h2>
                  <p className="flex-1 text-pretty text-sm text-muted-foreground">{c.verdict}</p>
                  <p className="flex items-center gap-4 font-mono text-[11px] text-muted-foreground tabular-nums">
                    <span className="text-emerald-600 dark:text-emerald-400">
                      {c.rows.filter((r) => r.win).length} we win
                    </span>
                    <span className="text-amber-600 dark:text-amber-500">
                      {c.rows.filter((r) => r.loss).length} we lose
                    </span>
                    <span>{(c.downloads / 1000).toFixed(0)}k/wk</span>
                  </p>
                  <span className="flex items-center gap-1.5 font-mono text-xs text-foreground">
                    Read it
                    <ArrowRight
                      className="size-3.5 transition-transform group-hover:translate-x-0.5 motion-reduce:transition-none"
                      aria-hidden
                    />
                  </span>
                </Link>
              </Reveal>
            ))}
          </div>
        </Section>

        <Section>
          <Reveal>
            <SectionHead
              index="02"
              label="or just try it"
              title="The fastest comparison is your own pointer."
              lede="Every calendar on this site is the real component. Drag something; press ⌥D. It takes less time than reading a table."
            />
          </Reveal>
          <Reveal delay={80}>
            <div className="mt-10 flex flex-wrap gap-3">
              <Button render={<Link href="/demo" />}>Open the live demo</Button>
              <Button variant="outline" render={<Link href="/docs/installation" />}>
                <PlanCopy of="installCta" />
              </Button>
            </div>
          </Reveal>
        </Section>
      </main>

      <SiteFooter />
    </div>
  );
}
