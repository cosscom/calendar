import type { ReactNode } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { InstallCta } from "@/components/landing/plan-copy";
import { Reveal } from "@/components/landing/reveal";
import { SiteFooter, SiteHeader } from "@/components/landing/site-chrome";
import { PageHero } from "@/components/site/page-hero";
import { Section, SectionHead } from "@/components/site/section";
import { TOOLS, type Tool } from "@/lib/tools";
import { cn } from "@/lib/utils";

export function ToolShell({ tool, children }: { tool: Tool; children: ReactNode }) {
  const others = TOOLS.filter((t) => t.slug !== tool.slug);

  return (
    <div className="flex flex-1 flex-col">
      <SiteHeader />

      <main className="flex flex-1 flex-col">
        <PageHero
          size="sm"
          eyebrow={[
            <Link key="tools" href="/tools" className="rounded-xs hover:text-foreground">
              tools
            </Link>,
            <span key="free" className="text-foreground">
              free
            </span>,
            "no account, nothing leaves your browser",
          ]}
          title={tool.name}
          lede={tool.lede}
        />

        <Section>{children}</Section>

        <Section>
          <Reveal>
            <SectionHead
              label="where this comes from"
              title="It is one function out of a calendar."
              lede={`This page runs ${tool.built} — the same code that ships in kloq, not a re-implementation. Every interaction in the calendar is built to this standard, which is the whole pitch.`}
            />
          </Reveal>
          <Reveal delay={80}>
            <div className="mt-10 flex flex-wrap gap-3">
              <Button render={<Link href={tool.docs} />}>Read the docs</Button>
              <Button variant="outline" render={<Link href="/demo" />}>
                Try the calendar
              </Button>
              <InstallCta variant="ghost" />
            </div>
          </Reveal>
        </Section>

        <Section>
          <Reveal>
            <SectionHead label="also free" title="The other four." />
          </Reveal>
          <ToolLinks tools={others} className="mt-10 sm:grid-cols-2" />
        </Section>
      </main>

      <SiteFooter />
    </div>
  );
}

/** A ruled grid of tool cards. The focus ring is inset because the frame clips its corners. */
export function ToolLinks({
  tools,
  className,
  children,
}: {
  tools: Tool[];
  className?: string;
  children?: (tool: Tool) => ReactNode;
}) {
  return (
    <ul className={cn("grid gap-px overflow-hidden rounded-xl border bg-border", className)}>
      {tools.map((tool) => (
        <li key={tool.slug} className="flex bg-card sm:last:odd:col-span-2">
          <Link
            href={`/tools/${tool.slug}`}
            className="group flex flex-1 flex-col gap-2 p-6 -outline-offset-2 transition-colors hover:bg-accent"
          >
            {children ? (
              children(tool)
            ) : (
              <>
                <h3 className="font-heading text-lg font-semibold tracking-tight text-balance">{tool.name}</h3>
                <p className="text-pretty text-sm text-muted-foreground">{tool.detail}</p>
              </>
            )}
          </Link>
        </li>
      ))}
    </ul>
  );
}
