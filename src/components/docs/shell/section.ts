import type * as PageTree from "fumadocs-core/page-tree";

export interface Section {
  index: string;
  label: string;
}

export const OVERVIEW: Section = { index: "00", label: "overview" };

/** The separator that precedes a page in meta.json, numbered by its position among separators. */
export function sectionOf(tree: PageTree.Root, url: string): Section {
  let count = 0;
  let current = OVERVIEW;
  const find = (nodes: PageTree.Node[]): Section | undefined => {
    for (const node of nodes) {
      if (node.type === "separator") {
        count += 1;
        current = {
          index: String(count).padStart(2, "0"),
          label: typeof node.name === "string" ? node.name.toLowerCase() : "",
        };
      } else if (node.type === "page") {
        if (node.url === url) return current;
      } else {
        if (node.index?.url === url) return current;
        const hit = find(node.children);
        if (hit) return hit;
      }
    }
  };
  return find(tree.children) ?? OVERVIEW;
}
