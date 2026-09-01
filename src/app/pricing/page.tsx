import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { waitlist } from "@/flags";
import registry from "@/registry/generated.json";
import { Button } from "@/components/ui/button";
import { Reveal } from "@/components/landing/reveal";
import { Row, Section, SectionHead, Sheet } from "@/components/landing/section";
import { SiteFooter, SiteHeader } from "@/components/landing/site-chrome";
import { TierCards } from "@/components/landing/tier-cards";
import { CHECKOUT_HREF, PRICE } from "@/components/landing/tiers";
import { Invite } from "@/components/pricing/invite";
import { JsonLd } from "@/components/seo/json-ld";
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

/* What the registry actually ships — counted from the payload /r/kloq.json serves, so it can't drift. */
const item = registry.items.find((i) => i.name === "kloq")!;
const countLines = (s: string) => s.split("\n").length;
const FILES = item.files.length;
const LINES = item.files.reduce((n, f) => n + countLines(f.content ?? ""), 0);
const DIRS = Object.entries(
  item.files.reduce<Record<string, { files: number; lines: number }>>((acc, f) => {
    const rest = f.path.replace(/^components\/kloq\//, "");
    const dir = rest.includes("/") ? rest.split("/")[0] + "/" : rest;
    acc[dir] ??= { files: 0, lines: 0 };
    acc[dir].files += 1;
    acc[dir].lines += countLines(f.content ?? "");
    return acc;
  }, {}),
).sort((a, b) => b[1].lines - a[1].lines);
const DEPS = item.dependencies ?? [];
const BLOCKS = registry.items.filter((i) => i.name !== "kloq").map((i) => i.name);

const WHAT: Record<string, string> = {
  "calendar/": "views, event panel, drag engine, ⌘K, chrome",
  "lib/": "quick add, rrule, ics, springs, projection, keymap",
  "design-mode/": "the ⌥D inspector",
  "ui/": "coss primitives",
  "styles/": "tokens, springs, nineteen themes",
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
        <section className="mt-8 sm:mt-12">
          <Sheet>
            <Row>
              <p className="landing-rise flex flex-wrap items-center gap-x-2 py-3 font-mono text-xs text-muted-foreground">
                <span>pricing</span>
                <span aria-hidden>·</span>
                <span>free on npm</span>
                <span aria-hidden>·</span>
                <span className="text-foreground">Source is {PRICE.cadence}</span>
              </p>
            </Row>
            <Row>
              <h1 className="landing-rise py-5 font-heading text-[clamp(2rem,4.5vw,3.75rem)] font-semibold leading-[1.02] tracking-[-0.03em] text-balance [animation-delay:80ms] sm:py-7">
                Your invite is on the calendar.
              </h1>
            </Row>
            <Row flush inner="grid divide-y xl:grid-cols-[minmax(0,1fr)_minmax(0,26rem)] xl:divide-x xl:divide-y-0">
              <p className="landing-rise max-w-3xl px-6 py-6 text-pretty text-lg text-muted-foreground [animation-delay:160ms]">
                npm is free, forever, with every feature. Source is a {PRICE.cadence} license: the whole calendar as
                files in your repo, through the shadcn registry. Accept the invite and it lands in about a minute.
              </p>
              <div className="landing-rise flex flex-col justify-center px-6 py-6 [animation-delay:200ms]">
                <p className="font-heading text-4xl font-semibold tracking-tight tabular-nums">
                  {PRICE.currency}
                  {PRICE.amount}
                  <span className="ml-2 text-base font-normal text-muted-foreground">
                    {PRICE.cadence} · {PRICE.scope}
                  </span>
                </p>
                <p className="mt-1 font-mono text-xs text-muted-foreground">or $0 on npm, with everything but the files</p>
              </div>
            </Row>
            <Row flush className="landing-rise [animation-delay:280ms]">
              <Invite />
            </Row>
          </Sheet>
        </section>

        <Section>
          <Reveal>
            <SectionHead
              index="01"
              label="what lands"
              title={
                <>
                  {FILES} files. {LINES.toLocaleString("en-US")} lines. In your tree.
                </>
              }
              lede="Counted from the payload the registry serves, not a brochure. One command copies all of it under components/kloq/ and installs the five dependencies it needs."
            />
          </Reveal>
          <Reveal delay={80}>
            <div className="mt-12 overflow-hidden rounded-xl border bg-card">
              <table className="w-full text-sm">
                <thead className="font-mono text-xs text-muted-foreground">
                  <tr className="border-b">
                    <th className="px-5 py-3 text-left font-normal">components/kloq/</th>
                    <th className="px-5 py-3 text-left font-normal max-sm:hidden">what</th>
                    <th className="px-5 py-3 text-right font-normal tabular-nums">files</th>
                    <th className="px-5 py-3 text-right font-normal tabular-nums">lines</th>
                  </tr>
                </thead>
                <tbody>
                  {DIRS.map(([dir, n]) => (
                    <tr key={dir} className="border-b last:border-b-0">
                      <td className="px-5 py-3 font-mono text-[13px]">{dir}</td>
                      <td className="px-5 py-3 text-muted-foreground max-sm:hidden">{WHAT[dir] ?? ""}</td>
                      <td className="px-5 py-3 text-right tabular-nums">{n.files}</td>
                      <td className="px-5 py-3 text-right tabular-nums">{n.lines.toLocaleString("en-US")}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="mt-3 font-mono text-xs text-muted-foreground">
              dependencies: {DEPS.join(" · ")} — blocks: {BLOCKS.join(" · ")}
            </p>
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
            <TierCards freeHref="/docs/installation" sourceHref={CHECKOUT_HREF} />
          </Reveal>
        </Section>

        <Section>
          <Reveal>
            <SectionHead index="03" label="questions" title="The short answers." />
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
                <Link className="underline underline-offset-4 hover:text-foreground" href="/source-license">
                  Kloq Source License
                </Link>
                .
              </p>
              <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
                <Button size="lg" render={<Link href={CHECKOUT_HREF} />}>
                  Get the source
                </Button>
                <Button size="lg" variant="outline" render={<Link href="/docs/installation" />}>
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
