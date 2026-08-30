"use client";

import type { ComponentProps, ReactNode } from "react";
import type { TOCItemType } from "fumadocs-core/toc";
import { DocsBody, DocsPage, useDocsPage } from "fumadocs-ui/layouts/docs/page";
import { TOCPopover, TOCProvider } from "fumadocs-ui/layouts/docs/page/slots/toc";
import { cn } from "@/lib/utils";
import { DocsPageFooter } from "./page-footer";
import type { Section } from "./section";
import { DocsToc } from "./toc";

function Container({ className, ...props }: ComponentProps<"article">) {
  const { full } = useDocsPage();
  return (
    <main className="grid justify-items-center [grid-area:main]" data-layout-main="">
      <article
        id="nd-page"
        data-layout-content=""
        data-full={full}
        {...props}
        className={cn(
          "flex w-full min-w-0 flex-col px-5 pt-10 pb-16 md:px-6 md:pt-14 xl:pt-16",
          full ? "max-w-[76rem]" : "max-w-[60rem]",
          className,
        )}
      />
    </main>
  );
}

const slots = {
  container: Container,
  footer: DocsPageFooter,
  toc: { provider: TOCProvider, main: DocsToc, popover: TOCPopover },
};

export function DocsPageShell({
  toc,
  full,
  header,
  editUrl,
  children,
}: {
  toc: TOCItemType[];
  full?: boolean;
  header?: { section: Section; title: string; description?: string };
  editUrl: string;
  children: ReactNode;
}) {
  return (
    <DocsPage
      toc={toc}
      full={full}
      slots={slots}
      breadcrumb={{ enabled: false }}
      footer={{
        children: (
          <p className="border-t py-4 font-mono text-xs text-muted-foreground">
            <a href={editUrl} target="_blank" rel="noreferrer noopener" className="transition-colors hover:text-foreground">
              Edit on GitHub ↗
            </a>
          </p>
        ),
      }}
    >
      {header && (
        <header className="mb-10 border-b pb-8">
          <div className="max-w-[44rem]">
            <p className="flex items-center gap-2 font-mono text-xs text-muted-foreground">
              <span className="text-red-500 tabular-nums">{header.section.index}</span>
              <span aria-hidden>·</span>
              <span>{header.section.label}</span>
            </p>
            <h1 className="mt-4 font-heading text-4xl font-semibold leading-[1.05] tracking-[-0.03em] text-balance sm:text-[2.75rem]">
              {header.title}
            </h1>
            {header.description && (
              <p className="mt-4 text-lg text-pretty text-muted-foreground">{header.description}</p>
            )}
          </div>
        </header>
      )}
      <DocsBody>{children}</DocsBody>
    </DocsPage>
  );
}
