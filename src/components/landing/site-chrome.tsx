import Link from "next/link";
import { Button } from "@/components/ui/button";
import { KloqWordmark } from "@/components/kloq-wordmark";

export function SiteHeader({ signedIn }: { signedIn: boolean }) {
  return (
    <header className="sticky top-0 z-50 border-b bg-background/80 backdrop-blur">
      <div className="flex h-14 w-full items-center justify-between px-6">
        <Link href="/" className="text-foreground">
          <KloqWordmark className="h-5" />
        </Link>
        <nav className="flex items-center gap-2">
          <Button
            size="sm"
            variant="ghost"
            render={<Link href="/demo" />}
            className="max-sm:hidden"
          >
            Demo
          </Button>
          <Button
            size="sm"
            variant="ghost"
            render={<Link href="/pricing" />}
            className="max-sm:hidden"
          >
            Pricing
          </Button>
          <Button
            size="sm"
            variant="ghost"
            render={<Link href="/integrations" />}
            className="max-sm:hidden"
          >
            Integrations
          </Button>
          <Button size="sm" variant="ghost" render={<Link href="/docs" />}>
            Docs
          </Button>
          {!signedIn && (
            <Button size="sm" variant="ghost" render={<Link href="/sign-in" />}>
              Sign in
            </Button>
          )}
          {signedIn ? (
            <Button size="sm" render={<Link href="/calendar" />}>
              Open my calendar
            </Button>
          ) : (
            <Button size="sm" render={<Link href="/sign-up" />}>
              Get started
            </Button>
          )}
        </nav>
      </div>
    </header>
  );
}

export function SiteFooter() {
  return (
    <footer className="border-t">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-6 py-8">
        <Link href="/" className="text-foreground">
          <KloqWordmark className="h-4.5" />
        </Link>
        <nav className="flex items-center gap-6 text-sm text-muted-foreground">
          <Link href="/demo" className="hover:text-foreground">
            Demo
          </Link>
          <Link href="/pricing" className="hover:text-foreground">
            Pricing
          </Link>
          <Link href="/integrations" className="hover:text-foreground">
            Integrations
          </Link>
          <Link href="/docs" className="hover:text-foreground">
            Docs
          </Link>
          <Link href="/sign-in" className="hover:text-foreground">
            Sign in
          </Link>
        </nav>
        <p className="text-sm text-muted-foreground">© 2026 kloq.</p>
      </div>
    </footer>
  );
}
