import { notFound } from "next/navigation";
import { source } from "@/lib/source";
import { pageMarkdown } from "@/lib/llms";

export const dynamic = "force-static";

/**
 * The raw-markdown twin of every docs page, reached as `/docs/<slug>.mdx` via
 * the rewrite in next.config.ts. Agents (and anyone who prefers `curl` to a
 * browser) get the source instead of the rendered shell.
 */
export async function GET(_req: Request, props: RouteContext<"/raw/docs/[[...slug]]">) {
  const { slug } = await props.params;
  const page = source.getPage(slug);
  if (!page) notFound();

  return new Response(pageMarkdown(page), {
    headers: { "content-type": "text/markdown; charset=utf-8" },
  });
}

export function generateStaticParams() {
  return source.generateParams();
}
