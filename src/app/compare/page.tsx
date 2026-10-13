import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { PanelGrid } from "@/components/compare/ruled";
import { Button } from "@/components/ui/button";
import { InstallCta } from "@/components/landing/plan-copy";
import { Reveal } from "@/components/landing/reveal";
import { SiteFooter, SiteHeader } from "@/components/landing/site-chrome";
import { PageHero } from "@/components/site/page-hero";
import { Mono, Section, SectionHead } from "@/components/site/section";
import { sourceCta } from "@/flags";
import { CHECKED, competitors } from "@/lib/compare";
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

export default async function Compare() {
  const all = competitors((await sourceCta()).tiers);
  return (
    <div className="flex flex-1 flex-col">
      <SiteHeader />

      <main className="flex flex-1 flex-col">
        <PageHero
          eyebrow={[
            "compare",
            "three libraries",
            <span key="checked" className="text-foreground">
              checked {CHECKED}
            </span>,
          ]}
          title="We left the losses in."
          lede={
            <>
              Every comparison page on the internet is written by one of the two products. So here is ours, with the same rule
              applied to all three: every number is read from npm or the other project&rsquo;s own site or repository, every
              page opens with the cases where you should install theirs instead, and kloq is version&nbsp;0.1.0 in public on
              each of them.
            </>
          }
          aside={
            <p className="text-pretty text-sm text-muted-foreground">
              If a number here has moved since {CHECKED}, the table is wrong. The sources are linked at the foot of every page so
              you can catch us at it.
            </p>
          }
        />

        <Section>
          <Reveal>
            <SectionHead
              index="01"
              label="the three"
              title="The libraries you are actually choosing between."
              lede="Picked because these are the ones a developer shortlists against an open-source React calendar — not because they are the easiest to beat."
            />
          </Reveal>
          <Reveal delay={80} className="mt-12">
            <PanelGrid className="lg:grid-cols-3">
              {all.map((c) => (
                <Link
                  key={c.slug}
                  href={`/compare/${c.slug}`}
                  className="group flex h-full flex-col gap-4 bg-card p-6 outline-none transition-colors hover:bg-accent/40 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
                >
                  <Mono>
                    {c.pkg} <span className="tabular-nums">v{c.version}</span>
                  </Mono>
                  <h3 className="font-heading text-2xl font-semibold tracking-tight text-balance">kloq vs {c.name}</h3>
                  <p className="flex-1 text-pretty text-sm text-muted-foreground">{c.verdict}</p>
                  <p className="flex items-center gap-4 font-mono text-xs text-muted-foreground tabular-nums">
                    <span className="text-success-foreground">{c.rows.filter((r) => r.win).length} we win</span>
                    <span className="text-warning-foreground">{c.rows.filter((r) => r.loss).length} we lose</span>
                    <span>{(c.downloads / 1000).toFixed(0)}k/wk</span>
                  </p>
                  <span className="flex items-center gap-1.5 font-mono text-xs text-foreground">
                    Read it
                    <ArrowRight className="size-3.5 transition-transform group-hover:translate-x-0.5 motion-reduce:transition-none" aria-hidden />
                  </span>
                </Link>
              ))}
            </PanelGrid>
          </Reveal>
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
              <Button size="lg" render={<Link href="/demo" />}>
                Open the live demo
              </Button>
              <InstallCta size="lg" variant="outline" />
            </div>
          </Reveal>
        </Section>
      </main>

      <SiteFooter />
    </div>
  );
}
