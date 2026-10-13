"use client";

import { Fragment, useMemo, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { useDocsSearch } from "fumadocs-core/search/client";
import { fetchClient } from "fumadocs-core/search/client/fetch";
import type { SortedResult } from "fumadocs-core/search";
import { FileText, Hash, TextIcon } from "lucide-react";
import {
  Command,
  CommandCollection,
  CommandDialog,
  CommandDialogPopup,
  CommandEmpty,
  CommandFooter,
  CommandGroup,
  CommandGroupLabel,
  CommandInput,
  CommandItem,
  CommandList,
  CommandPanel,
} from "@/components/ui/command";
import { Kbd } from "@/components/ui/kbd";

type Group = { value: string; label: string; items: SortedResult[] };

const START: Group = {
  value: "start",
  label: "Start here",
  items: [
    ["Quick start", "/docs/quick-start"],
    ["Installation", "/docs/installation"],
    ["Playground", "/docs/playground"],
    ["Examples", "/docs/examples"],
    ["API reference", "/docs/api"],
  ].map(([content, url]) => ({ id: url, url, type: "page", content })),
};

/** A page result opens a group; the headings and text that follow it belong to that page. */
function group(results: SortedResult[]): Group[] {
  const groups: Group[] = [];
  for (const r of results) {
    if (r.type === "page" || groups.length === 0) {
      groups.push({ value: r.id, label: r.breadcrumbs?.slice(1).join(" · ") || "Docs", items: [r] });
    } else {
      groups[groups.length - 1].items.push(r);
    }
  }
  return groups;
}

/** The search API returns markdown with `<mark>` around each hit. */
function rich(text: string): ReactNode {
  return text.split(/(<mark>.*?<\/mark>|`[^`]+`)/g).map((part, i) => {
    if (part.startsWith("<mark>"))
      return (
        <mark key={i} className="bg-transparent font-medium text-foreground underline decoration-brand underline-offset-4">
          {part.slice(6, -7)}
        </mark>
      );
    if (part.startsWith("`")) return <code key={i}>{part.slice(1, -1).replace(/<\/?mark>/g, "")}</code>;
    return <Fragment key={i}>{part.replace(/\*\*|__/g, "")}</Fragment>;
  });
}

const ICON = { page: FileText, heading: Hash, text: TextIcon };

export default function DocsSearchDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const router = useRouter();
  const client = useMemo(() => fetchClient({ api: `${process.env.NEXT_PUBLIC_KLOQ_BASE_PATH ?? ""}/api/search` }), []);
  const { search, setSearch, query } = useDocsSearch({ client });
  const groups = useMemo(() => (Array.isArray(query.data) ? group(query.data) : search ? [] : [START]), [query.data, search]);

  return (
    <CommandDialog open={open} onOpenChange={onOpenChange}>
      <CommandDialogPopup
        aria-label="Search the docs"
        /* the input is the dialog's only tab stop; without this Tab lands on a focus guard and leaves */
        onKeyDown={(e) => {
          if (e.key === "Tab") e.preventDefault();
        }}
      >
        <Command items={groups} value={search} onValueChange={setSearch} filter={null}>
          <CommandInput placeholder="Search the docs" />
          <CommandPanel>
            <CommandList className="max-h-96">
              <CommandEmpty>{query.isLoading ? "Searching…" : "No results."}</CommandEmpty>
              <CommandCollection>
                {(g: Group) => (
                  <CommandGroup key={g.value} items={g.items}>
                    <CommandGroupLabel>{g.label}</CommandGroupLabel>
                    <CommandCollection>
                      {(r: SortedResult) => {
                        const Icon = ICON[r.type];
                        return (
                          <CommandItem
                            key={r.id}
                            value={r.id}
                            className={r.type === "page" ? "font-medium" : "ps-6 text-muted-foreground"}
                            onClick={() => {
                              onOpenChange(false);
                              router.push(r.url);
                            }}
                          >
                            <Icon aria-hidden className="me-2 size-4 shrink-0 self-start text-muted-foreground" />
                            <span className="line-clamp-2 min-w-0 flex-1">{rich(r.content)}</span>
                          </CommandItem>
                        );
                      }}
                    </CommandCollection>
                  </CommandGroup>
                )}
              </CommandCollection>
            </CommandList>
          </CommandPanel>
          <CommandFooter>
            <span className="flex items-center gap-1.5">
              <Kbd>↑</Kbd>
              <Kbd>↓</Kbd>
              navigate
            </span>
            <span className="flex items-center gap-1.5">
              <Kbd>↵</Kbd>
              open
            </span>
          </CommandFooter>
        </Command>
      </CommandDialogPopup>
    </CommandDialog>
  );
}
