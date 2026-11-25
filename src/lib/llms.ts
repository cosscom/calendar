import { readFileSync } from "node:fs";
import { join } from "node:path";
import type * as PageTree from "fumadocs-core/page-tree";
import { source } from "@/lib/source";
import { abs } from "@/lib/site";
import { registryConfigJson, registryIndexUrl } from "@/lib/registry-public";
import pieces from "../../packages/kloq/bin/pieces.json";
import { groupedChoices, plan, type PickerData } from "../../packages/kloq/bin/plan.mjs";

type Page = ReturnType<typeof source.getPages>[number];

/** `/docs/theming` → `/docs/theming.mdx`, the raw-markdown twin every page serves. */
export const rawUrl = (url: string) => `${url}.mdx`;

/**
 * The docs grouped by the `---Section---` separators in meta.json, in tree
 * order — the same grouping a reader sees in the sidebar, so llms.txt and the
 * site can't tell different stories about how the manual is organised.
 */
export function docsSections(): { label: string; pages: Page[] }[] {
  const out: { label: string; pages: Page[] }[] = [];
  let current = { label: "Overview", pages: [] as Page[] };
  out.push(current);

  const walk = (nodes: PageTree.Node[]) => {
    for (const node of nodes) {
      if (node.type === "separator") {
        current = { label: typeof node.name === "string" ? node.name : "", pages: [] };
        out.push(current);
      } else if (node.type === "page") {
        const page = source.getPageByHref(node.url)?.page;
        if (page) current.pages.push(page);
      } else {
        if (node.index) {
          const page = source.getPageByHref(node.index.url)?.page;
          if (page) current.pages.push(page);
        }
        walk(node.children);
      }
    }
  };
  walk(source.getPageTree().children);

  return out.filter((section) => section.pages.length > 0);
}

/**
 * The .mdx exactly as authored. Resolved under a literal `content/docs` prefix
 * rather than the loader's `absolutePath`, so Turbopack can scope the trace to
 * that folder instead of pulling the whole project into the server bundle.
 */
export function readSource(page: Page): string {
  return readFileSync(join(process.cwd(), "content/docs", page.path), "utf8");
}

const FRONTMATTER = /^---\r?\n[\s\S]*?\r?\n---\r?\n?/;

/** What the picker's example ticks: one view and one feature, so the output shows both. */
const PICKER_EXAMPLE = ["month-view", "event-panel"];

/**
 * The docs picker is a client component, so the markdown twin gets what it
 * would show instead: the pieces on offer, and one worked choice from the same
 * planner the picker and `kloq init` run.
 */
export function piecePickerMarkdown(): string {
  const data = pieces as PickerData;
  const fence = (lang: string, title: string, body: string) =>
    `\`\`\`${lang} title="${title}"\n${body.trimEnd()}\n\`\`\``;
  const offered = groupedChoices(data).map(
    ({ group, pieces }) =>
      `**${group}**\n\n${pieces.map((piece) => `- \`${piece.name}\` — ${piece.description}`).join("\n")}`,
  );
  const example = plan(data, PICKER_EXAMPLE);
  return [
    "The page has an interactive picker here. The pieces it offers:",
    ...offered,
    `Ticking ${example.chosen.map((name) => `\`${name}\``).join(" and ")} gives:`,
    fence("bash", "terminal", example.command),
    fence("css", "app/globals.css", example.styles),
    fence("tsx", "calendar.tsx", example.component),
  ].join("\n\n");
}

/**
 * One page as standalone markdown: a real h1 and description (the frontmatter
 * carries those, and a stripped body would otherwise start mid-sentence),
 * then the body, then a link home so a quoted answer can cite the source.
 */
export function pageMarkdown(page: Page): string {
  const body = readSource(page)
    .replace(FRONTMATTER, "")
    .replaceAll("<RegistryConfig />", `\`\`\`json title="components.json"\n${registryConfigJson()}\n\`\`\``)
    .replaceAll("<code><RegistryIndexUrl /></code>", `\`${registryIndexUrl()}\``)
    .replaceAll("<RegistryIndexUrl />", registryIndexUrl())
    .replaceAll("<PiecePicker />", piecePickerMarkdown)
    .trim();
  const head = [`# ${page.data.title}`];
  if (page.data.description) head.push("", `> ${page.data.description}`);
  head.push("", `Source: ${abs(page.url)}`);
  return [...head, "", body, ""].join("\n");
}
