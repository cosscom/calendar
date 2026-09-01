import Link from "next/link";
import { Button } from "@/components/ui/button";
import { KloqWordmark } from "@/components/kloq-wordmark";
import { SchemeToggle } from "./scheme-toggle";
import { sourceCta } from "@/flags";

export async function SiteHeader() {
  const cta = await sourceCta();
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
          <Button size="sm" variant="ghost" render={<Link href={cta.href} />} className="max-[359px]:hidden">
            {cta.nav}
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

export async function SiteFooter() {
  const cta = await sourceCta();
  return (
    <footer className="border-t">
      <div className="mx-auto max-w-6xl px-6 py-8">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <Link href="/" className="text-foreground">
              <KloqWordmark className="h-4.5" />
            </Link>
            <span className="rounded-full border px-2 py-0.5 font-mono text-[11px] text-muted-foreground">v0.1.0</span>
          </div>
          <nav aria-label="Footer" className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-muted-foreground">
            <Link href="/docs" className="hover:text-foreground">Docs</Link>
            <Link href="/demo" className="hover:text-foreground">Demo</Link>
            <Link href={cta.href} className="hover:text-foreground">{cta.nav}</Link>
            <Link href="/compare" className="hover:text-foreground">Compare</Link>
          </nav>
        </div>
        <div className="mt-6 flex flex-col gap-2 border-t pt-4 font-mono text-[11px] text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
          <p>© 2026 kloq</p>
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span>npm · MIT</span>
            <span aria-hidden>·</span>
            <Link href="/source-license" className="underline decoration-border underline-offset-4 hover:text-foreground">
              Source license
            </Link>
          </p>
        </div>
      </div>
    </footer>
  );
}
