import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { createRelativeLink } from "fumadocs-ui/mdx";
import { source } from "@/lib/source";
import { getMDXComponents } from "@/components/docs/mdx";
import { DocsPageShell } from "@/components/docs/shell/page-shell";
import { sectionOf } from "@/components/docs/shell/section";
import { JsonLd } from "@/components/seo/json-ld";
import { abs, canonical } from "@/lib/site";
import { docsSchema } from "@/lib/structured-data";

export default async function Page(props: PageProps<"/docs/[[...slug]]">) {
  const { slug } = await props.params;
  const page = source.getPage(slug);
  if (!page) notFound();

  const MDX = page.data.body;
  // the index page is a hero (<DocsHome />) that carries its own eyebrow and h1
  const header = slug?.length
    ? { section: sectionOf(source.getPageTree(), page.url), title: page.data.title, description: page.data.description }
    : undefined;
  return (
    <>
      <JsonLd
        data={docsSchema({
          title: page.data.title,
          description: page.data.description,
          url: page.url,
        })}
      />
      <DocsPageShell toc={page.data.toc} full={page.data.full} header={header}>
        <MDX components={getMDXComponents({ a: createRelativeLink(source, page) })} />
      </DocsPageShell>
    </>
  );
}

export async function generateStaticParams() {
  return source.generateParams();
}

export async function generateMetadata(
  props: PageProps<"/docs/[[...slug]]">,
): Promise<Metadata> {
  const { slug } = await props.params;
  const page = source.getPage(slug);
  if (!page) notFound();
  const title = page.data.title;
  const description = page.data.description;
  const image = {
    url: abs(`/og/docs${page.url.replace(/^\/docs/, "")}`),
    width: 1200,
    height: 630,
    alt: `${title} — kloq React calendar`,
  };
  return {
    title,
    description,
    alternates: canonical(page.url),
    openGraph: {
      type: "article",
      title: `${title} — kloq React calendar`,
      description,
      url: abs(page.url),
      images: [image],
    },
    twitter: {
      card: "summary_large_image",
      title: `${title} — kloq React calendar`,
      description,
      images: [image],
    },
  };
}
