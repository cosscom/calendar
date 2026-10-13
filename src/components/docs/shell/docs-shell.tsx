"use client";

import { lazy, useEffect, useSyncExternalStore, type ReactNode } from "react";
import type * as PageTree from "fumadocs-core/page-tree";
import { useSearchContext } from "fumadocs-ui/contexts/search";
import { DocsLayout } from "fumadocs-ui/layouts/docs";
import { RootProvider } from "fumadocs-ui/provider/next";
import { baseOptions } from "@/lib/layout.shared";
import { DocsContainer } from "./container";
import { DocsSidebar } from "./sidebar";
import { DocsSidebarProvider, DocsSidebarTrigger, useDocsSidebar } from "./sidebar-state";

const SearchDialog = lazy(() => import("./search-dialog"));

const slots = {
  container: DocsContainer,
  sidebar: { provider: DocsSidebarProvider, root: DocsSidebar, trigger: DocsSidebarTrigger, useSidebar: useDocsSidebar },
};

const noSubscribe = () => () => {};
const isApple = () => !/Windows|Linux/i.test(window.navigator.userAgent);

function MetaOrControl() {
  return useSyncExternalStore(noSubscribe, isApple, () => true) ? "⌘" : "Ctrl";
}

/* A live <Kloq> that owns the keyboard claims ⌘K for its palette (and preventDefaults it on
   `document`, ahead of fumadocs' window listener); the search only answers unclaimed presses. */
const SEARCH_HOTKEY = [
  { key: (e: KeyboardEvent) => (e.metaKey || e.ctrlKey) && !e.defaultPrevented, display: <MetaOrControl /> },
  { key: "k", display: "K" },
];

declare global {
  interface Window {
    __kloqDocsSearchArm?: () => boolean;
  }
}

/* Replays a ⌘K that EARLY_SEARCH_SCRIPT caught before hydration (see early-search-script.ts).
   Armed from a macrotask so the early listener outlives every effect of the mount commit. */
function EarlySearch() {
  const { setOpenSearch } = useSearchContext();
  useEffect(() => {
    const t = window.setTimeout(() => {
      if (window.__kloqDocsSearchArm?.()) setOpenSearch(true);
    }, 0);
    return () => window.clearTimeout(t);
  }, [setOpenSearch]);
  return null;
}

export function DocsShell({ tree, children }: { tree: PageTree.Root; children: ReactNode }) {
  return (
    <RootProvider theme={{ enabled: false }} search={{ SearchDialog, preload: false, hotKey: SEARCH_HOTKEY }}>
      <EarlySearch />
      <DocsLayout tree={tree} {...baseOptions()} slots={slots}>
        {children}
      </DocsLayout>
    </RootProvider>
  );
}
