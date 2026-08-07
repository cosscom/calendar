import Link from "next/link";

import { KloqWordmark } from "@/components/kloq-wordmark";

/**
 * The shell both auth routes sit in: wordmark, a centred column, nothing else.
 *
 * No session check here. A layout is the wrong place for one — it does not
 * re-run on every navigation into its subtree, so a guard written here is a
 * guard that can go stale. The redirect for an already-signed-in visitor lives
 * in each page, which is also where the docs put it.
 *
 * Typed as a plain `children` prop rather than `LayoutProps<…>`: the helper's
 * generic is a URL path, and `(auth)` is a route group, so this layout has two
 * of them and no single one to name.
 */
export default function AuthLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-1 flex-col">
      <header className="p-4">
        <Link href="/" className="inline-block text-foreground">
          <KloqWordmark className="h-5" />
        </Link>
      </header>

      <main className="flex flex-1 items-center justify-center px-6 pb-24">
        <div className="w-full max-w-sm">{children}</div>
      </main>
    </div>
  );
}
