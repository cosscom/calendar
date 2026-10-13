"use client";

import { Fragment } from "react";
import Link from "next/link";
import { usePathname } from "fumadocs-core/framework";
import { useSearchContext } from "fumadocs-ui/contexts/search";
import { Menu, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Kbd } from "@/components/ui/kbd";
import { KloqWordmark } from "@/components/kloq-wordmark";
import { SchemeToggle } from "@/components/landing/scheme-toggle";
import { cn } from "@/lib/utils";
import { DocsSidebarTrigger } from "./sidebar-state";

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
  return (
    <header className="sticky top-0 z-40 h-14 border-b bg-background/80 backdrop-blur">
      <div className="flex h-full items-center justify-between gap-4 px-4 sm:px-6">
        <a
          href="#nd-page"
          className="absolute top-3 left-4 z-10 -translate-y-16 rounded-md border bg-background px-3 py-1.5 text-sm font-medium shadow-md focus:translate-y-0 sm:left-6"
        >
          Skip to content
        </a>
        <div className="flex items-center gap-2">
          <Link href="/" className="rounded-sm text-foreground">
            <KloqWordmark className="h-5" />
          </Link>
          <span aria-hidden className="h-4 w-px bg-border" />
          <Button size="xs" variant="ghost" render={<Link href="/docs" />} className="font-mono text-muted-foreground">
            docs
          </Button>
        </div>
        <nav aria-label="Primary" className="flex items-center gap-1">
          {NAV.map((item) => {
            const active = item.isActive(pathname);
            return (
              <Button
                key={item.url}
                size="sm"
                variant="ghost"
                aria-current={active ? "page" : undefined}
                data-pressed={active ? "" : undefined}
                render={<Link href={item.url} />}
                className={cn("max-md:hidden", !active && "text-muted-foreground hover:text-foreground")}
              >
                {item.text}
              </Button>
            );
          })}
          <SearchPill className="mx-1 max-md:hidden" />
          <span className="max-md:hidden md:contents">
            <SchemeToggle />
          </span>
          <Button size="sm" render={<Link href="/docs/installation" />} className="max-md:hidden">
            Install
          </Button>
          <SearchButton className="md:hidden" />
          <DocsSidebarTrigger className="md:hidden">
            <Menu />
          </DocsSidebarTrigger>
        </nav>
      </div>
    </header>
  );
}

function SearchPill({ className }: { className?: string }) {
  const { enabled, hotKey, setOpenSearch } = useSearchContext();
  if (!enabled) return null;
  return (
    <Button
      size="sm"
      variant="outline"
      data-search-full=""
      onClick={() => setOpenSearch(true)}
      className={cn("pe-1 font-normal text-muted-foreground", className)}
    >
      Search
      <Kbd>
        {hotKey.map((k, i) => (
          <Fragment key={i}>{k.display}</Fragment>
        ))}
      </Kbd>
    </Button>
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
