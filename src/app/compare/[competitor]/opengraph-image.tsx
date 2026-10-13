import { siteLabel } from "@/lib/site";
import { notFound } from "next/navigation";
import { CHECKED, COMPETITORS } from "@/lib/compare";
import { ogImage, OG_SIZE, OG_CONTENT_TYPE } from "@/lib/og";

export const alt = "kloq compared";
export const size = OG_SIZE;
export const contentType = OG_CONTENT_TYPE;

export default async function Image(props: PageProps<"/compare/[competitor]">) {
  const { competitor } = await props.params;
  const data = COMPETITORS.find((c) => c.slug === competitor);
  if (!data) notFound();

  return ogImage({
    title: `kloq vs ${data.name}`,
    eyebrow: siteLabel(`/compare/${data.slug}`),
    event: {
      label: "The honest comparison",
      detail: `the rows we lose, left in · checked ${CHECKED}`,
      color: "sky",
    },
  });
}

export function generateStaticParams() {
  return COMPETITORS.map((c) => ({ competitor: c.slug }));
}
