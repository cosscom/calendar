import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ComparePage } from "@/components/compare/compare-page";
import { JsonLd } from "@/components/seo/json-ld";
import { sourceCta } from "@/flags";
import { COMPETITORS, competitorBySlug } from "@/lib/compare";
import { abs, canonical } from "@/lib/site";
import { compareSchema } from "@/lib/structured-data";

export default async function Page(props: PageProps<"/compare/[competitor]">) {
  const { competitor } = await props.params;
  const data = competitorBySlug(competitor, (await sourceCta()).tiers);
  if (!data) notFound();

  return (
    <>
      <JsonLd data={compareSchema(data)} />
      <ComparePage competitor={data} />
    </>
  );
}

export function generateStaticParams() {
  return COMPETITORS.map((c) => ({ competitor: c.slug }));
}

export async function generateMetadata(
  props: PageProps<"/compare/[competitor]">,
): Promise<Metadata> {
  const { competitor } = await props.params;
  const data = competitorBySlug(competitor, (await sourceCta()).tiers);
  if (!data) notFound();

  const title = `kloq vs ${data.name} — an honest ${data.query}`;
  const description = data.verdict;
  const url = `/compare/${data.slug}`;
  const image = {
    url: abs(`${url}/opengraph-image`),
    width: 1200,
    height: 630,
    alt: `kloq vs ${data.name}`,
  };
  return {
    title: { absolute: title },
    description,
    alternates: canonical(url),
    openGraph: { type: "article", title, description, url: abs(url), images: [image] },
    twitter: { card: "summary_large_image", title, description, images: [image] },
  };
}
