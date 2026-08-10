import type { ReactNode } from "react";

import { getSession } from "@/server/identity";
import { SiteHeader, SiteFooter } from "@/components/landing/site-chrome";
import { DocsSidebar } from "@/components/docs/docs-sidebar";

export default async function DocsLayout({
  children,
}: {
  children: ReactNode;
}) {
  const session = await getSession();

  return (
    <div className="flex flex-1 flex-col">
      <SiteHeader signedIn={session !== null} />
      <main className="flex-1">
        <div className="mx-auto max-w-6xl px-6 py-12">
          <div className="grid gap-12 lg:grid-cols-[13rem_1fr]">
            <aside className="max-lg:hidden">
              <div className="sticky top-20 max-h-[calc(100dvh-6rem)] overflow-y-auto pb-8 pr-2">
                <DocsSidebar />
              </div>
            </aside>
            <details className="group rounded-xl border px-4 py-3 lg:hidden">
              <summary className="cursor-pointer select-none text-sm font-medium">
                Docs navigation
              </summary>
              <div className="pt-4">
                <DocsSidebar />
              </div>
            </details>
            <div className="min-w-0">{children}</div>
          </div>
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
