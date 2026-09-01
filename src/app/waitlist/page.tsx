import type { Metadata } from "next";
import Link from "next/link";
import { Reveal } from "@/components/landing/reveal";
import { Row, Section, SectionHead, Sheet } from "@/components/landing/section";
import { SiteFooter, SiteHeader } from "@/components/landing/site-chrome";
import { TIERS } from "@/components/landing/tiers";
import { WaitlistForm } from "@/components/waitlist/form";
import { abs, canonical } from "@/lib/site";

const TITLE = "Waitlist — kloq Source";
const DESCRIPTION =
  "Source is invite-only for now: the whole calendar as commercially licensed files in your repo. Join the waitlist and we'll email you when your copy is ready.";

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: canonical("/waitlist"),
  openGraph: { title: TITLE, description: DESCRIPTION, url: abs("/waitlist") },
  twitter: { card: "summary_large_image", title: TITLE, description: DESCRIPTION },
};

const FAQ: [string, string][] = [
  ["What is Source?", `${TIERS.source.blurb} npm stays free, forever, with every feature.`],
  ["When do invites go out?", "In small batches, oldest first. You get one email when it's your turn, with a link to check out."],
  ["Do I need to wait to use kloq?", "No. npm install kloq gives you the compiled build today. Switching to Source later is a change of import paths."],
];

export default function Waitlist() {
  return (
    <div className="flex flex-1 flex-col">
      <SiteHeader />
      <main className="flex flex-1 flex-col">
        <section className="mt-8 sm:mt-12">
          <Sheet>
            <Row>
              <p className="landing-rise flex flex-wrap items-center gap-x-2 py-3 font-mono text-xs text-muted-foreground">
                <span>waitlist</span>
                <span aria-hidden>·</span>
                <span>free on npm</span>
                <span aria-hidden>·</span>
                <span className="text-foreground">Source is invite-only</span>
              </p>
            </Row>
            <Row>
              <h1 className="landing-rise py-5 font-heading text-[clamp(2rem,4.5vw,3.75rem)] font-semibold leading-[1.02] tracking-[-0.03em] text-balance [animation-delay:80ms] sm:py-7">
                Get on the calendar.
              </h1>
            </Row>
            <Row flush inner="grid divide-y xl:grid-cols-[minmax(0,1fr)_minmax(0,32rem)] xl:divide-x xl:divide-y-0">
              <div className="landing-rise flex flex-col gap-4 px-6 py-6 [animation-delay:160ms]">
                <p className="max-w-2xl text-pretty text-lg text-muted-foreground">
                  Source is the paid tier: the whole calendar as files in your repo, through the shadcn registry. We’re
                  opening it in small batches. Leave your email and we’ll send one message when your copy is ready.
                </p>
                <ul className="flex flex-col gap-2 text-sm text-muted-foreground">
                  {TIERS.source.points.map((pt) => (
                    <li key={pt} className="flex gap-2.5">
                      <span aria-hidden className="mt-2 size-1.5 shrink-0 rounded-full bg-foreground/40" />
                      <span>{pt}</span>
                    </li>
                  ))}
                </ul>
                <p className="font-mono text-xs text-muted-foreground">
                  can’t wait?{" "}
                  <Link href="/docs/installation" className="text-foreground underline decoration-border underline-offset-4 hover:decoration-foreground">
                    npm install kloq →
                  </Link>
                </p>
              </div>
              <div className="landing-rise px-6 py-6 [animation-delay:200ms]">
                <WaitlistForm />
              </div>
            </Row>
          </Sheet>
        </section>

        <Section>
          <Reveal>
            <SectionHead index="01" label="questions" title="The short answers." />
          </Reveal>
          <Reveal delay={80}>
            <dl className="mt-12 grid gap-x-12 border-t md:grid-cols-2">
              {FAQ.map(([q, a]) => (
                <div key={q} className="border-b py-5">
                  <dt className="font-medium">{q}</dt>
                  <dd className="mt-1.5 text-pretty text-sm leading-6 text-muted-foreground">{a}</dd>
                </div>
              ))}
            </dl>
          </Reveal>
        </Section>
      </main>
      <SiteFooter />
    </div>
  );
}
