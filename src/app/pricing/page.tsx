import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { waitlist } from "@/flags";
import { RuledBody, RuledCell, RuledColumn, RuledHeader, RuledRow, RuledRowHead, RuledTable } from "@/components/compare/ruled";
import { Button } from "@/components/ui/button";
import { Reveal } from "@/components/landing/reveal";
import { SiteFooter, SiteHeader } from "@/components/landing/site-chrome";
import { TierCards } from "@/components/landing/tier-cards";
import { CHECKOUT_HREF, INSTALL_HREF, PRICE, SOURCE_FACTS } from "@/components/landing/tiers";
import { Faq } from "@/components/pricing/faq";
import { Invite } from "@/components/pricing/invite";
import WHAT_LANDS from "@/components/registry/what-lands.json";
import { JsonLd } from "@/components/seo/json-ld";
import { PageHero } from "@/components/site/page-hero";
import { Mono, Row, Section, SectionHead } from "@/components/site/section";
import { TEXT_LINK } from "@/components/site/text-link";
import { abs, canonical } from "@/lib/site";
import { faqSchema, productSchema } from "@/lib/structured-data";

const TITLE = "Pricing — free on npm, or license the source";
const DESCRIPTION =
  "Free on npm, forever. Source is a one-time license: the whole calendar as files in your repo, through the shadcn registry.";

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: canonical("/pricing"),
  openGraph: { title: TITLE, description: DESCRIPTION, url: abs("/pricing") },
  twitter: { card: "summary_large_image", title: TITLE, description: DESCRIPTION },
};

const { files: FILES, lines: LINES, dirs: DIRS } = WHAT_LANDS;
const { dependencies: DEPS, blocks: BLOCKS } = SOURCE_FACTS;
const count = (n: number) => n.toLocaleString("en-US");

const WHAT: Record<string, string> = {
  "calendar/": "views, event panel, drag engine, ⌘K, chrome",
  "lib/": "quick add, rrule, ics, springs, projection, keymap",
  "timeline/": "the resource timeline: rows, bars, drag across resources",
  "ui/": "coss primitives",
  "styles/": "tokens, springs, nineteen themes",
  "design-mode/": "the ⌥D inspector",
  "index.ts": "the public API",
  "LICENSE.kloq.md": "the Kloq Source License",
  "test/": "DOM setup and fixtures for tests",
  "settings.ts": "the kloq/settings entry",
};

const FAQ: [string, string][] = [
  [
    "Do I need both?",
    "No. npm is the compiled build; Source is the same calendar as files. Pick one — switching later is a change of import paths, kloq/… to @/components/kloq/….",
  ],
  [
    "What exactly lands?",
    `The whole library under components/kloq/ — ${FILES} files today — and the CLI installs its ${DEPS.length} npm dependencies. The add-on blocks (${BLOCKS.join(", ")}) declare it as a dependency, so installing any of them pulls the calendar in.`,
  ],
  [
    "Does it update under me?",
    "Never. Nothing changes unless you re-run the CLI on purpose. That is the trade: the licensed source lives in your tree, under your control.",
  ],
  [
    "What do I need?",
    "React 19, Tailwind CSS v4, a browser with pointer events and WAAPI (every evergreen one), and a container with a real height.",
  ],
  [
    "Will it fight my styles?",
    "Every token lives on [data-kloq-root] — the calendar and the container its menus render into. It never writes to :root, html, body or *.",
  ],
  [
    "Can I try it first?",
    "Everything on this site is the real component — the calendar above, the landing page hero, the demo. Drag things around; press ⌥D.",
  ],
];

export default async function Pricing() {
  if (await waitlist()) redirect("/waitlist");
  return (
    <div className="flex flex-1 flex-col">
      <JsonLd data={productSchema} />
      <JsonLd data={faqSchema(FAQ)} />
      <SiteHeader />

      <main className="flex flex-1 flex-col">
        <PageHero
          eyebrow={[
            "pricing",
            "free on npm",
            <span key="source" className="text-foreground">
              Source is {PRICE.cadence}
            </span>,
          ]}
          title="Your invite is on the calendar."
          lede={`npm is free, forever, with every feature. Source is a ${PRICE.cadence} license: the whole calendar as files in your repo, through the shadcn registry. Accept the invite and it lands in about a minute.`}
          aside={
            <>
              <p className="font-heading text-4xl font-semibold tracking-tight tabular-nums">
                {PRICE.currency}
                {PRICE.amount}
                <span className="ml-2 text-base font-normal text-muted-foreground">
                  {PRICE.cadence} · {PRICE.scope}
                </span>
              </p>
              <Mono className="mt-1 block">or $0 on npm, with everything but the files</Mono>
            </>
          }
        >
          <Row flush className="landing-rise [animation-delay:280ms]">
            <Invite />
          </Row>
        </PageHero>

        <Section>
          <Reveal>
            <SectionHead
              index="01"
              label="what lands"
              title={
                <>
                  {FILES} files. {count(LINES)} lines. In your tree.
                </>
              }
              lede={`Counted from the payload the registry serves, not a brochure. One command copies all of it under components/kloq/ and installs the ${DEPS.length} dependencies it needs.`}
            />
          </Reveal>
          <Reveal delay={80} className="mt-12">
            <RuledTable caption="What the registry copies into components/kloq/">
              <RuledHeader>
                <RuledRow>
                  <RuledColumn>components/kloq/</RuledColumn>
                  <RuledColumn className="max-sm:hidden">what</RuledColumn>
                  <RuledColumn className="text-right max-sm:ps-0">files</RuledColumn>
                  <RuledColumn className="text-right">lines</RuledColumn>
                </RuledRow>
              </RuledHeader>
              <RuledBody>
                {DIRS.map((dir) => (
                  <RuledRow key={dir.path}>
                    <RuledRowHead className="font-mono">
                      {dir.path}
                      <span className="mt-1 block font-sans text-xs text-muted-foreground sm:hidden">{WHAT[dir.path]}</span>
                    </RuledRowHead>
                    <RuledCell className="text-muted-foreground max-sm:hidden">{WHAT[dir.path]}</RuledCell>
                    <RuledCell className="text-right tabular-nums max-sm:ps-0">{dir.files}</RuledCell>
                    <RuledCell className="text-right tabular-nums">{count(dir.lines)}</RuledCell>
                  </RuledRow>
                ))}
              </RuledBody>
            </RuledTable>
            <Mono className="mt-3 block">
              dependencies: {DEPS.join(" · ")} — blocks: {BLOCKS.join(" · ")}
            </Mono>
          </Reveal>
        </Section>

        <Section className="bg-muted/30">
          <Reveal>
            <SectionHead
              index="02"
              label="two tiers"
              title="Same component. Different address."
              lede="Everything kloq does is in both. The only question is whether it lives in node_modules or in your tree."
            />
          </Reveal>
          <Reveal delay={80} className="mt-12">
            <TierCards freeHref={INSTALL_HREF} sourceHref={CHECKOUT_HREF} />
          </Reveal>
        </Section>

        <Section>
          <Reveal>
            <SectionHead index="03" label="questions" title="The short answers." />
          </Reveal>
          <Reveal delay={80}>
            <Faq items={FAQ} className="mt-12" />
          </Reveal>
        </Section>

        <Section>
          <Reveal>
            <div className="flex flex-col items-center text-center">
              <h2 className="font-heading text-4xl font-semibold tracking-tight text-balance sm:text-5xl">Accept the invite.</h2>
              <p className="mt-4 max-w-md text-pretty text-lg text-muted-foreground">
                {PRICE.currency}
                {PRICE.amount}, {PRICE.cadence}. Or stay on npm for free — it is the same calendar.
              </p>
              <p className="mt-3 max-w-md text-pretty text-sm text-muted-foreground">
                Source purchases are governed by the{" "}
                <Link className={TEXT_LINK} href="/source-license">
                  Kloq Source License
                </Link>
                .
              </p>
              <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
                <Button size="lg" render={<a href={CHECKOUT_HREF} />}>
                  Get the source
                </Button>
                <Button size="lg" variant="outline" render={<Link href={INSTALL_HREF} />}>
                  npm install kloq
                </Button>
              </div>
            </div>
          </Reveal>
        </Section>
      </main>

      <SiteFooter />
    </div>
  );
}
