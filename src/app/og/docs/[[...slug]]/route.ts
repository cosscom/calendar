import { siteLabel } from "@/lib/site";
import { notFound } from "next/navigation";
import { source } from "@/lib/source";
import { sectionOf } from "@/components/docs/shell/section";
import { ogImage } from "@/lib/og";

export const dynamic = "force-static";

/**
 * A social card per docs page, on the same grid-fragment lockup as the landing
 * and demo cards: the page title as the headline, its frontmatter description
 * in the event block.
 *
 * It is a route handler rather than an `opengraph-image.tsx` beside the page
 * because Next refuses any segment after an optional catch-all — `page.tsx`
 * lives at `docs/[[...slug]]`, so nothing can nest under it. `generateMetadata`
 * points `openGraph.images` here.
 */

/** the detail line doesn't wrap — clip rather than let it run out of the card */
const clip = (text: string, max = 66) =>
  text.length <= max ? text : text.slice(0, max).trimEnd() + "…";

export async function GET(_req: Request, props: RouteContext<"/og/docs/[[...slug]]">) {
  const { slug } = await props.params;
  const page = source.getPage(slug);
  if (!page) notFound();

  const section = sectionOf(source.getPageTree(), page.url);
  return ogImage({
    title: page.data.title,
    eyebrow: siteLabel(page.url),
    event: {
      label: section.label,
      detail: clip(page.data.description ?? "the kloq manual"),
      color: "blue",
    },
  });
}

export function generateStaticParams() {
  return source.generateParams();
}
