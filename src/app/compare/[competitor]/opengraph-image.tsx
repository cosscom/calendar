import { notFound } from "next/navigation";
import { COMPETITORS, competitorBySlug } from "@/lib/compare";
import { ogImage, OG_SIZE, OG_CONTENT_TYPE } from "@/lib/og";

export const alt = "kloq compared";
export const size = OG_SIZE;
export const contentType = OG_CONTENT_TYPE;

export default async function Image(props: PageProps<"/compare/[competitor]">) {
  const { competitor } = await props.params;
  const data = competitorBySlug(competitor);
  if (!data) notFound();

  return ogImage({
    title: `kloq vs ${data.name}`,
    eyebrow: `kloq.dev/compare/${data.slug}`,
    event: {
      label: "The honest comparison",
      // the losses are the point of the page, so they go on the card
      detail: `${data.rows.filter((r) => r.win).length} rows we win · ${data.rows.filter((r) => r.loss).length} we lose`,
      color: "sky",
    },
  });
}

export function generateStaticParams() {
  return COMPETITORS.map((c) => ({ competitor: c.slug }));
}
