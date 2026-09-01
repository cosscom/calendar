import Link from "next/link";
import { Button } from "@/components/ui/button";
import { KloqWordmark } from "@/components/kloq-wordmark";
import { SchemeToggle } from "./scheme-toggle";

export function SiteHeader() {
  return (
    <header className="sticky top-0 z-50 border-b bg-background/80 backdrop-blur">
      <div className="flex h-14 w-full items-center justify-between px-6">
        <Link href="/" className="text-foreground">
          <KloqWordmark className="h-5" />
        </Link>
        <nav className="flex items-center gap-1.5">
          <Button size="sm" variant="ghost" render={<Link href="/demo" />} className="max-sm:hidden">
            Demo
          </Button>
          <Button size="sm" variant="ghost" render={<Link href="/docs" />}>
            Docs
          </Button>
          <Button size="sm" variant="ghost" render={<Link href="/compare" />} className="max-lg:hidden">
            Compare
          </Button>
          <Button size="sm" variant="ghost" render={<Link href="/pricing" />} className="max-[359px]:hidden">
            Pricing
          </Button>
          <SchemeToggle />
          <Button size="sm" render={<Link href="/docs/installation" />}>
            Install
          </Button>
        </nav>
      </div>
    </header>
  );
}

export function SiteFooter() {
  return (
    <footer className="border-t">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-6 py-8">
        <div className="flex items-center gap-3">
          <Link href="/" className="text-foreground">
            <KloqWordmark className="h-4.5" />
          </Link>
          <span className="rounded-full border px-2 py-0.5 font-mono text-[11px] text-muted-foreground">v0.1.0</span>
        </div>
        <nav className="flex flex-wrap items-center gap-6 text-sm text-muted-foreground">
          <Link href="/demo" className="hover:text-foreground">Demo</Link>
          <Link href="/docs" className="hover:text-foreground">Docs</Link>
          <Link href="/pricing" className="hover:text-foreground">Pricing</Link>
          <Link href="/docs/registry" className="hover:text-foreground">Registry</Link>
          <Link href="/docs/playground" className="hover:text-foreground">Playground</Link>
          <Link href="/compare" className="hover:text-foreground">Compare</Link>
          <Link href="/tools" className="hover:text-foreground">Tools</Link>
          <Link href="/source-license" className="hover:text-foreground">Source license</Link>
        </nav>
        <p className="text-sm text-muted-foreground">npm: MIT · Source: proprietary · © 2026 kloq</p>
      </div>
    </footer>
  );
}
