import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { createRelativeLink } from "fumadocs-ui/mdx";
import { source } from "@/lib/source";
import { getMDXComponents } from "@/components/docs/mdx";
import { DocsPageShell } from "@/components/docs/shell/page-shell";
import { sectionOf } from "@/components/docs/shell/section";
import { GITHUB_URL } from "@/components/landing/site-chrome";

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
    <DocsPageShell
      toc={page.data.toc}
      full={page.data.full}
      header={header}
      editUrl={`${GITHUB_URL}/blob/main/content/docs/${page.path}`}
    >
      <MDX components={getMDXComponents({ a: createRelativeLink(source, page) })} />
    </DocsPageShell>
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
  return {
    title: `kloq — ${page.data.title}`,
    description: page.data.description,
  };
}
