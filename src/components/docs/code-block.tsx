import { createHighlighter, type Highlighter } from "shiki";

import { cn } from "@/lib/utils";

/**
 * The docs code block — the landing page's CodeCard silhouette (dark card,
 * faux file-tab title bar) with real shiki highlighting inside.
 *
 * Server-only: highlighting happens at render, so no grammar or theme ever
 * reaches the client bundle. The highlighter is a module-wide singleton kept
 * on `globalThis` so dev-mode module reloads don't leak instances.
 */

const LANGS = ["tsx", "ts", "bash", "json", "css"] as const;
export type CodeLang = (typeof LANGS)[number];

const HIGHLIGHTER_KEY = "__kloq_docs_highlighter__" as const;

type HighlighterCache = { [HIGHLIGHTER_KEY]?: Promise<Highlighter> };

function getHighlighter(): Promise<Highlighter> {
  const cache = globalThis as HighlighterCache;
  cache[HIGHLIGHTER_KEY] ??= createHighlighter({
    themes: ["github-dark-default"],
    langs: [...LANGS],
  });
  return cache[HIGHLIGHTER_KEY];
}

export async function CodeBlock({
  title,
  lang = "tsx",
  code,
  className,
}: {
  /** faux file-tab label, e.g. "app/calendar.tsx" or "terminal" */
  title?: string;
  lang?: CodeLang;
  code: string;
  className?: string;
}) {
  const highlighter = await getHighlighter();
  const html = highlighter.codeToHtml(code.trim(), {
    lang,
    theme: "github-dark-default",
    colorReplacements: { "#0d1117": "transparent" },
  });

  return (
    <div
      className={cn(
        "overflow-hidden rounded-xl border bg-zinc-950 text-sm shadow-lg dark:border-zinc-800",
        className,
      )}
    >
      {title && (
        <div className="border-b border-zinc-800 px-4 py-2.5 font-mono text-xs text-zinc-500">
          {title}
        </div>
      )}
      <div
        className="overflow-x-auto p-4 font-mono leading-6 [&_pre]:outline-none"
        // shiki output is generated server-side from literals in our pages
        dangerouslySetInnerHTML={{ __html: html }}
      />
    </div>
  );
}
