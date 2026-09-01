import { docsSections, pageMarkdown } from "@/lib/llms";

export const dynamic = "force-static";

/** llms-full.txt — the whole manual inlined, for a model that would rather not fetch 40 URLs. */
export function GET() {
  const parts = ["# kloq — the complete documentation", ""];
  for (const section of docsSections()) {
    parts.push(`---`, "", `## ${section.label}`, "");
    for (const page of section.pages) parts.push(pageMarkdown(page), "");
  }

  return new Response(parts.join("\n"), {
    headers: { "content-type": "text/plain; charset=utf-8" },
  });
}
