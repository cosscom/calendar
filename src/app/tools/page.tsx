import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { InstallCta, PlanCopy } from "@/components/landing/plan-copy";
import { Reveal } from "@/components/landing/reveal";
import { SiteFooter, SiteHeader } from "@/components/landing/site-chrome";
import { PageHero } from "@/components/site/page-hero";
import { Section, SectionHead } from "@/components/site/section";
import { ToolLinks } from "@/components/tools/tool-shell";
import { TOOLS } from "@/lib/tools";
import { abs, canonical } from "@/lib/site";

const TITLE = "Free calendar and date tools — RRULE, time zones, spring easing";
const DESCRIPTION =
  "Five small tools built from the functions inside kloq: an RRULE explainer and builder, a time zone overlap map, a spring-to-CSS-linear() generator, and a natural-language date parser that shows its working.";

export const metadata: Metadata = {
  title: { absolute: TITLE },
  description: DESCRIPTION,
  alternates: canonical("/tools"),
  openGraph: { title: TITLE, description: DESCRIPTION, url: abs("/tools") },
  twitter: { card: "summary_large_image", title: TITLE, description: DESCRIPTION },
};

export default function Tools() {
  return (
    <div className="flex flex-1 flex-col">
      <SiteHeader />

      <main className="flex flex-1 flex-col">
        <PageHero
          eyebrow={[
            "tools",
            <span key="free" className="text-foreground">
              free
            </span>,
            "no account, nothing leaves your browser",
          ]}
          title="Five functions, taken out of the calendar."
          lede="A calendar has to solve some genuinely annoying problems that have nothing to do with calendars: what a recurrence rule means and how to write one, what easing a spring makes, which words in a sentence were a date, when everyone is awake at once. kloq solves all of them as pure, exported, tested functions — so here they are as pages, free, with nothing to sign up for."
          aside={
            <p className="text-pretty text-sm text-muted-foreground">
              Each page runs the real export, not a copy. If a tool here gets something wrong, the calendar gets it
              wrong too — which is a good reason for us to keep them honest.
            </p>
          }
        />

        <Section>
          <Reveal>
            <SectionHead index="01" label="the tools" title="Pick one." />
          </Reveal>
          <Reveal delay={80}>
            <ToolLinks tools={TOOLS} className="mt-12 sm:grid-cols-2 lg:grid-cols-3">
              {(tool) => (
                <>
                  <p className="font-mono text-xs text-muted-foreground">{tool.detail}</p>
                  <h3 className="mt-2 font-heading text-2xl font-semibold tracking-tight text-balance">{tool.name}</h3>
                  <p className="mt-2 flex-1 text-pretty text-sm text-muted-foreground">{tool.lede}</p>
                  <span className="mt-2 flex items-center gap-1.5 font-mono text-xs text-foreground">
                    Open it
                    <ArrowRight
                      className="size-3.5 transition-transform group-hover:translate-x-0.5 motion-reduce:transition-none"
                      aria-hidden
                    />
                  </span>
                </>
              )}
            </ToolLinks>
          </Reveal>
        </Section>

        <Section>
          <Reveal>
            <SectionHead
              index="02"
              label="the calendar they came from"
              title="All five ship inside one React component."
              lede={
                <>
                  Recurrence, quick add, the zone layer and the spring sampler are all exported from kloq alongside the
                  calendar itself — <PlanCopy of="toolsLede" />.
                </>
              }
            />
          </Reveal>
          <Reveal delay={80}>
            <div className="mt-10 flex flex-wrap gap-3">
              <Button render={<Link href="/demo" />}>Open the live demo</Button>
              <InstallCta variant="outline" />
            </div>
          </Reveal>
        </Section>
      </main>

      <SiteFooter />
    </div>
  );
}
