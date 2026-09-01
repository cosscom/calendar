import { docsSections, rawUrl } from "@/lib/llms";
import { abs } from "@/lib/site";
import { waitlist } from "@/flags";

export const dynamic = "force-static";

/**
 * llms.txt — the map. Every entry links the `.mdx` twin rather than the HTML
 * page, so an agent that follows one link gets markdown instead of a docs
 * shell it has to strip.
 */
export async function GET() {
  const paused = await waitlist();
  const lines = [
    "# kloq",
    "",
    "> A React calendar component obsessed with micro-perfection: hand-tuned drag",
    "> physics, a design mode that annotates its own craft, a ⌘K command palette,",
    "> RRULE recurrence and ICS in both directions. Ships two ways — `npm install",
    "> kloq` for the compiled build, or the shadcn registry (`npx shadcn add",
    "> @kloq/kloq`) which lands the whole library in your repo as licensed source you can edit.",
    "",
    "Every docs page below is also served as raw markdown at the same URL + `.mdx`.",
    `The whole manual as one file: ${abs("/llms-full.txt")}`,
    "",
    "## Site",
    "",
    `- [Home](${abs("/")}): what kloq is, the interactions, and the two ways to install it.`,
    `- [Live demo](${abs("/demo")}): the full calendar backed by localStorage — drag things around.`,
    paused
      ? `- [Waitlist](${abs("/waitlist")}): kloq is coming soon — join the list and get one email when your copy is ready.`
      : `- [Pricing](${abs("/pricing")}): free on npm; source is a one-time license through the registry.`,
  ];

  for (const section of docsSections()) {
    lines.push("", `## ${section.label}`, "");
    for (const page of section.pages) {
      const link = `[${page.data.title}](${abs(rawUrl(page.url))})`;
      lines.push(page.data.description ? `- ${link}: ${page.data.description}` : `- ${link}`);
    }
  }

  return new Response(lines.join("\n") + "\n", {
    headers: { "content-type": "text/plain; charset=utf-8" },
  });
}
