import Link from "next/link";
import { Check, Minus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PlanCopy } from "@/components/landing/plan-copy";
import { Reveal } from "@/components/landing/reveal";
import { Row, Section, SectionHead, Sheet } from "@/components/landing/section";
import { SiteFooter, SiteHeader } from "@/components/landing/site-chrome";
import { CHECKED, type Competitor } from "@/lib/compare";
import { cn } from "@/lib/utils";

/**
 * One comparison page, from the data in `src/lib/compare.ts`.
 *
 * The structural decision: the section that says when to pick *them* comes
 * before the section that says when to pick kloq. A comparison page that only
 * argues one way is an advert, and readers know it on sight.
 */

/** Row verdict, drawn rather than implied — a claim you can see the shape of. */
function Verdict({ win, loss }: { win?: boolean; loss?: boolean }) {
  if (win)
    return (
      <span className="inline-flex items-center gap-1.5 font-mono text-[11px] text-emerald-600 dark:text-emerald-400">
        <Check className="size-3.5" aria-hidden />
        kloq
      </span>
    );
  if (loss)
    return (
      <span className="inline-flex items-center gap-1.5 font-mono text-[11px] text-amber-600 dark:text-amber-500">
        <X className="size-3.5" aria-hidden />
        them
      </span>
    );
  return (
    <span className="inline-flex items-center gap-1.5 font-mono text-[11px] text-muted-foreground">
      <Minus className="size-3.5" aria-hidden />
      even
    </span>
  );
}

export function ComparePage({ competitor: c }: { competitor: Competitor }) {
  const wins = c.rows.filter((r) => r.win).length;
  const losses = c.rows.filter((r) => r.loss).length;

  return (
    <div className="flex flex-1 flex-col">
      <SiteHeader />

      <main className="flex flex-1 flex-col">
        {/* Hero — the verdict first, because that is what the reader came for */}
        <section className="mt-8 sm:mt-12">
          <Sheet>
            <Row>
              <p className="landing-rise flex flex-wrap items-center gap-x-2 py-3 font-mono text-xs text-muted-foreground">
                <Link href="/compare" className="hover:text-foreground">
                  compare
                </Link>
                <span aria-hidden>·</span>
                <span className="text-foreground">kloq vs {c.name}</span>
                <span aria-hidden>·</span>
                <span>checked {CHECKED}</span>
              </p>
            </Row>
            <Row>
              <h1 className="landing-rise py-5 font-heading text-[clamp(1.9rem,4vw,3.25rem)] font-semibold leading-[1.05] tracking-[-0.03em] text-balance [animation-delay:80ms] sm:py-7">
                {c.verdict}
              </h1>
            </Row>
            <Row flush inner="grid divide-y xl:grid-cols-[minmax(0,1fr)_minmax(0,22rem)] xl:divide-x xl:divide-y-0">
              <p className="landing-rise max-w-3xl px-6 py-6 text-pretty text-lg text-muted-foreground [animation-delay:160ms]">
                {c.lede}
              </p>
              <dl className="landing-rise grid grid-cols-2 gap-x-6 gap-y-4 px-6 py-6 [animation-delay:200ms]">
                <div>
                  <dt className="font-mono text-[11px] text-muted-foreground">{c.pkg}</dt>
                  <dd className="mt-1 font-heading text-lg font-semibold tabular-nums">v{c.version}</dd>
                </div>
                <div>
                  <dt className="font-mono text-[11px] text-muted-foreground">npm, last week</dt>
                  <dd className="mt-1 font-heading text-lg font-semibold tabular-nums">
                    {c.downloads.toLocaleString("en-US")}
                  </dd>
                </div>
                <div>
                  <dt className="font-mono text-[11px] text-muted-foreground">rows kloq wins</dt>
                  <dd className="mt-1 font-heading text-lg font-semibold tabular-nums">{wins}</dd>
                </div>
                <div>
                  <dt className="font-mono text-[11px] text-muted-foreground">rows kloq loses</dt>
                  <dd className="mt-1 font-heading text-lg font-semibold tabular-nums">{losses}</dd>
                </div>
              </dl>
            </Row>
          </Sheet>
        </section>

        <Section>
          <Reveal>
            <SectionHead
              index="01"
              label="side by side"
              title="The table, with the losses left in."
              lede={`Every number below was read from npm or from ${c.name}'s own pricing page on ${CHECKED}. Sources are at the foot of the page — check them.`}
            />
          </Reveal>
          <Reveal delay={80}>
            <div className="mt-12 overflow-x-auto rounded-xl border bg-card">
              <table className="w-full min-w-[46rem] text-sm">
                <thead className="font-mono text-xs text-muted-foreground">
                  <tr className="border-b">
                    <th scope="col" className="px-5 py-3 text-left font-normal"> </th>
                    <th scope="col" className="px-5 py-3 text-left font-normal text-foreground">kloq</th>
                    <th scope="col" className="px-5 py-3 text-left font-normal">{c.name}</th>
                    <th scope="col" className="px-5 py-3 text-right font-normal">verdict</th>
                  </tr>
                </thead>
                <tbody>
                  {c.rows.map((row) => (
                    <tr key={row.label} className="border-b last:border-b-0 align-top">
                      <th scope="row" className="px-5 py-4 text-left font-medium">
                        {row.label}
                        {row.note && (
                          <span className="mt-1 block text-xs font-normal text-muted-foreground">{row.note}</span>
                        )}
                      </th>
                      <td className={cn("px-5 py-4", row.win && "text-foreground")}>{row.kloq}</td>
                      <td className={cn("px-5 py-4 text-muted-foreground", row.loss && "text-foreground")}>
                        {row.them}
                      </td>
                      <td className="whitespace-nowrap px-5 py-4 text-right">
                        <Verdict win={row.win} loss={row.loss} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Reveal>
        </Section>

        {/* Them first. This is the section that makes the next one credible. */}
        <Section>
          <Reveal>
            <SectionHead
              index="02"
              label={`choose ${c.name.toLowerCase()}`}
              title={<>When {c.name} is the right answer.</>}
              lede="Four cases where we would tell you to install theirs. If one of them is your case, stop reading — you have your answer and it isn't us."
            />
          </Reveal>
          <div className="mt-12 grid gap-px overflow-hidden rounded-xl border bg-border sm:grid-cols-2">
            {c.chooseThem.map((item, i) => (
              <Reveal key={item.title} delay={i * 60}>
                <div className="h-full bg-card p-6">
                  <h3 className="font-heading text-lg font-semibold tracking-tight text-balance">{item.title}</h3>
                  <p className="mt-2 text-pretty text-sm text-muted-foreground">{item.body}</p>
                </div>
              </Reveal>
            ))}
          </div>
        </Section>

        <Section>
          <Reveal>
            <SectionHead
              index="03"
              label="choose kloq"
              title="And when we would say ours."
              lede="The narrower case — but it is the one this whole library was built for."
            />
          </Reveal>
          <div className="mt-12 grid gap-px overflow-hidden rounded-xl border bg-border sm:grid-cols-2">
            {c.chooseKloq.map((item, i) => (
              <Reveal key={item.title} delay={i * 60}>
                <div className="h-full bg-card p-6">
                  <h3 className="font-heading text-lg font-semibold tracking-tight text-balance">{item.title}</h3>
                  <p className="mt-2 text-pretty text-sm text-muted-foreground">{item.body}</p>
                </div>
              </Reveal>
            ))}
          </div>
        </Section>

        <Section>
          <Reveal>
            <SectionHead
              index="04"
              label="migration"
              title={<>What moving off {c.name} looks like.</>}
              lede="Not a codemod — an honest sketch of which concept becomes which. Most of the work is deleting things."
            />
          </Reveal>
          <Reveal delay={80}>
            <div className="mt-12 overflow-hidden rounded-xl border bg-card">
              {c.migration.map((step) => (
                <div key={step.from} className="grid gap-x-6 gap-y-2 border-b p-6 last:border-b-0 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
                  <div className="flex flex-col gap-2 md:flex-row md:items-center md:gap-3">
                    <code className="rounded-md border bg-background px-2 py-1 font-mono text-xs text-muted-foreground">
                      {step.from}
                    </code>
                    <span aria-hidden className="font-mono text-xs text-red-500 max-md:hidden">
                      →
                    </span>
                    <code className="rounded-md border bg-background px-2 py-1 font-mono text-xs text-foreground">
                      {step.to}
                    </code>
                  </div>
                  <p className="text-sm text-muted-foreground">{step.note}</p>
                </div>
              ))}
            </div>
          </Reveal>
        </Section>

        <Section>
          <Reveal>
            <SectionHead
              index="05"
              label="check us"
              title="Where these numbers came from."
              lede={`Read on ${CHECKED}. If something below has moved, the table is wrong and we would like to know.`}
            />
          </Reveal>
          <Reveal delay={80}>
            <ul className="mt-10 flex flex-col gap-3">
              {c.sources.map((source) => (
                <li key={source.href}>
                  <a
                    href={source.href}
                    rel="nofollow noopener"
                    className="font-mono text-sm text-muted-foreground underline underline-offset-4 hover:text-foreground"
                  >
                    {source.label}
                  </a>
                </li>
              ))}
            </ul>
            <div className="mt-12 flex flex-wrap gap-3">
              <Button render={<Link href="/demo" />}>Try the calendar</Button>
              <Button variant="outline" render={<Link href="/docs/installation" />}>
                <PlanCopy of="installCta" />
              </Button>
              <Button variant="ghost" render={<Link href="/compare" />}>
                All comparisons
              </Button>
            </div>
          </Reveal>
        </Section>
      </main>

      <SiteFooter />
    </div>
  );
}
