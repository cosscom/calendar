import type { Metadata } from "next";
import { QuickAddParser } from "@/components/tools/quick-add-parser";
import { ToolShell } from "@/components/tools/tool-shell";
import { JsonLd } from "@/components/seo/json-ld";
import { toolBySlug } from "@/lib/tools";
import { abs, canonical } from "@/lib/site";
import { toolSchema } from "@/lib/structured-data";

const tool = toolBySlug("quick-add")!;

export const metadata: Metadata = {
  title: { absolute: tool.title },
  description: tool.description,
  alternates: canonical(`/tools/${tool.slug}`),
  openGraph: {
    title: tool.title,
    description: tool.description,
    url: abs(`/tools/${tool.slug}`),
  },
  twitter: { card: "summary_large_image", title: tool.title, description: tool.description },
};

export default function Page() {
  return (
    <>
      <JsonLd data={toolSchema({ name: tool.name, description: tool.description, slug: tool.slug })} />
      <ToolShell tool={tool}>
        <QuickAddParser />
      </ToolShell>
    </>
  );
}
