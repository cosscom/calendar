"use client";

import { Fragment } from "react";
import Link from "next/link";
import { usePathname } from "fumadocs-core/framework";
import { useSearchContext } from "fumadocs-ui/contexts/search";
import { useDocsLayout } from "fumadocs-ui/layouts/docs";
import { Menu, Search } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Kbd } from "@/components/ui/kbd";
import { KloqWordmark } from "@/components/kloq-wordmark";
import { SchemeToggle } from "@/components/landing/scheme-toggle";
import { GITHUB_URL } from "@/components/landing/site-chrome";
import { cn } from "@/lib/utils";
import { GithubMark } from "./github-mark";

const NAV = [
  {
    text: "Docs",
    url: "/docs",
    isActive: (p: string) => !p.startsWith("/docs/examples") && !p.startsWith("/docs/playground"),
  },
  { text: "Examples", url: "/docs/examples", isActive: (p: string) => p.startsWith("/docs/examples") },
  { text: "Playground", url: "/docs/playground", isActive: (p: string) => p.startsWith("/docs/playground") },
  { text: "Demo", url: "/demo", isActive: () => false },
];

export function DocsTopBar() {
  const pathname = usePathname();
  const { slots } = useDocsLayout();
  const SidebarTrigger = slots.sidebar.trigger;

  return (
    <header className="sticky top-0 z-40 h-14 border-b bg-background/80 backdrop-blur">
      <div className="flex h-full items-center justify-between gap-4 px-4 sm:px-6">
        <div className="flex items-center gap-3">
          <Link href="/" className="text-foreground">
            <KloqWordmark className="h-5" />
          </Link>
          <span aria-hidden className="h-4 w-px bg-border" />
          <Link href="/docs" className="font-mono text-xs text-muted-foreground transition-colors hover:text-foreground">
            docs
          </Link>
        </div>
        <nav className="flex items-center gap-1">
          {NAV.map((item) => {
            const active = item.isActive(pathname);
            return (
              <Button
                key={item.url}
                size="sm"
                variant="ghost"
                render={<Link href={item.url} aria-current={active ? "page" : undefined} />}
                className={cn("max-md:hidden", !active && "text-muted-foreground hover:text-foreground")}
              >
                {item.text}
              </Button>
            );
          })}
          <SearchPill className="mx-1 max-md:hidden" />
          <Button
            size="icon-sm"
            variant="ghost"
            render={<a href={GITHUB_URL} aria-label="GitHub" />}
            className="max-md:hidden"
          >
            <GithubMark className="size-4" />
          </Button>
          <span className="max-md:hidden md:contents">
            <SchemeToggle />
          </span>
          <Button size="sm" render={<Link href="/docs/installation" />} className="max-md:hidden">
            Install
          </Button>
          <SearchButton className="md:hidden" />
          <SidebarTrigger className={cn(buttonVariants({ variant: "ghost", size: "icon-sm" }), "md:hidden")}>
            <Menu />
          </SidebarTrigger>
        </nav>
      </div>
    </header>
  );
}

function SearchPill({ className }: { className?: string }) {
  const { enabled, hotKey, setOpenSearch } = useSearchContext();
  if (!enabled) return null;
  return (
    <button
      type="button"
      data-search-full=""
      onClick={() => setOpenSearch(true)}
      className={cn(
        "inline-flex h-7 items-center gap-2.5 rounded-md border bg-background ps-2.5 pe-1 font-mono text-xs text-muted-foreground transition-colors hover:border-foreground/25 hover:text-foreground",
        className,
      )}
    >
      Search
      <Kbd className="font-mono">
        {hotKey.map((k, i) => (
          <Fragment key={i}>{k.display}</Fragment>
        ))}
      </Kbd>
    </button>
  );
}

function SearchButton({ className }: { className?: string }) {
  const { enabled, setOpenSearch } = useSearchContext();
  if (!enabled) return null;
  return (
    <Button
      size="icon-sm"
      variant="ghost"
      aria-label="Search"
      data-search=""
      onClick={() => setOpenSearch(true)}
      className={className}
    >
      <Search />
    </Button>
  );
}
