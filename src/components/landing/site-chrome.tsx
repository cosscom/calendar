import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { KloqWordmark } from "@/components/kloq-wordmark";
import { CONTAINER } from "@/components/site/section";
import { FooterNav, HeaderMenu, HeaderNav, type NavItem } from "@/components/site/site-nav";
import { sourceCta } from "@/flags";
import { cn } from "@/lib/utils";
import { SchemeToggle } from "./scheme-toggle";
import type { Cta } from "./tiers";

const navItems = (cta: Cta): NavItem[] => [
  { href: "/demo", label: "Demo" },
  { href: "/docs", label: "Docs" },
  { href: "/tools", label: "Tools" },
  { href: "/compare", label: "Compare" },
  { href: cta.href, label: cta.nav },
];

export async function SiteHeader() {
  const cta = await sourceCta();
  const items = navItems(cta);
  return (
    <>
      <header className="sticky top-0 z-50 border-b bg-background/80 backdrop-blur">
        <div className={cn(CONTAINER, "flex h-14 items-center justify-between gap-3 px-6")}>
          <a
            href="#content"
            className="absolute top-3 left-6 z-10 -translate-y-16 rounded-md border bg-background px-3 py-1.5 text-sm font-medium shadow-md focus:translate-y-0"
          >
            Skip to content
          </a>
          <Link href="/" className="rounded-sm text-foreground">
            <KloqWordmark className="h-5" />
          </Link>
          <nav aria-label="Primary" className="flex items-center gap-1.5">
            {/* the primary action already goes to cta.href on the waitlist */}
            <HeaderNav items={items.filter((item) => item.href !== cta.installHref)} />
            <SchemeToggle />
            <Button size="sm" render={<Link href={cta.installHref} />}>
              {cta.headerCta}
            </Button>
            <HeaderMenu items={items} />
          </nav>
        </div>
      </header>
      <div id="content" tabIndex={-1} className="outline-none" />
    </>
  );
}

export async function SiteFooter() {
  const cta = await sourceCta();
  return (
    <footer className="border-t">
      <div className={cn(CONTAINER, "px-6 py-8")}>
        <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <Link href="/" className="rounded-sm text-foreground">
              <KloqWordmark className="h-4.5" />
            </Link>
            <Badge variant="outline" className="font-mono font-normal text-muted-foreground">
              v0.1.0
            </Badge>
          </div>
          <nav aria-label="Footer" className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-muted-foreground">
            <FooterNav items={navItems(cta)} />
          </nav>
        </div>
        <div className="mt-6 flex flex-col gap-2 border-t pt-4 font-mono text-2xs text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
          <p>© 2026 kloq</p>
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span>npm · MIT</span>
            <span aria-hidden>·</span>
            <Link href="/source-license" className="-my-1.5 rounded-sm py-1.5 underline decoration-muted-foreground underline-offset-4 hover:text-foreground">
              Source license
            </Link>
          </p>
        </div>
      </div>
    </footer>
  );
}
