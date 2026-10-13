import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Reveal } from "@/components/landing/reveal";
import { SiteFooter, SiteHeader } from "@/components/landing/site-chrome";
import { TIERS } from "@/components/landing/tiers";
import { Faq } from "@/components/pricing/faq";
import { PageHero } from "@/components/site/page-hero";
import { Section, SectionHead } from "@/components/site/section";
import { WaitlistForm } from "@/components/waitlist/form";
import { waitlist } from "@/flags";
import { abs, canonical } from "@/lib/site";

const TITLE = "Waitlist — kloq is coming soon";
const DESCRIPTION =
  "kloq is opening in small batches. Join the waitlist and we’ll email you when your copy of the calendar is ready.";

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: canonical("/waitlist"),
  openGraph: { title: TITLE, description: DESCRIPTION, url: abs("/waitlist") },
  twitter: { card: "summary_large_image", title: TITLE, description: DESCRIPTION },
};

const FAQ: [string, string][] = [
  ["What is kloq?", "A calendar component for React 19 and Tailwind v4: six views, hand-tuned drag physics, a ⌘K palette and a design mode, all behind one <Kloq>."],
  ["What do I get?", "Two ways in. npm gives you the compiled, typed build. The registry copies the whole calendar into your repo as files you can edit, through one shadcn command. Same component, same API."],
  ["When do invites go out?", "In small batches, oldest first. You get one email when it’s your turn."],
  ["Can I try it now?", "Yes — everything on this site is the real component. Open the demo, drag things around, press ⌥D."],
];

export default async function Waitlist() {
  if (!(await waitlist())) redirect("/pricing");
  return (
    <div className="flex flex-1 flex-col">
      <SiteHeader />
      <main className="flex flex-1 flex-col">
        <PageHero
          eyebrow={[
            "waitlist",
            <span key="soon" className="text-foreground">
              coming soon
            </span>,
          ]}
          title="Get on the calendar."
          lede="kloq ships two ways: the compiled build on npm, or the whole calendar as files in your repo through the shadcn registry. We’re opening both in small batches. Leave your email and we’ll send one message when your copy is ready."
          ledeExtra={
            <ul className="flex list-disc flex-col gap-2 pl-4 text-sm text-muted-foreground marker:text-muted-foreground">
              {TIERS.source.points.map((point) => (
                <li key={point} className="pl-1">
                  {point}
                </li>
              ))}
            </ul>
          }
          aside={<WaitlistForm />}
        />

        <Section>
          <Reveal>
            <SectionHead index="01" label="questions" title="The short answers." />
          </Reveal>
          <Reveal delay={80}>
            <Faq items={FAQ} className="mt-12" />
          </Reveal>
        </Section>
      </main>
      <SiteFooter />
    </div>
  );
}
