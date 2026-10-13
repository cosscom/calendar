"use client";

import type { ComponentProps, ReactNode } from "react";
import type { TOCItemType } from "fumadocs-core/toc";
import { DocsBody, DocsPage, useDocsPage } from "fumadocs-ui/layouts/docs/page";
import { TOCProvider } from "fumadocs-ui/layouts/docs/page/slots/toc";
import { Eyebrow } from "@/components/site/pin";
import { cn } from "@/lib/utils";
import { DocsPageFooter } from "./page-footer";
import type { Section } from "./section";
import { DocsToc, DocsTocPopover } from "./toc";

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
          full ? "max-w-304" : "max-w-240",
          className,
        )}
      />
    </main>
  );
}

const slots = {
  container: Container,
  footer: DocsPageFooter,
  toc: { provider: TOCProvider, main: DocsToc, popover: DocsTocPopover },
};

export function DocsPageShell({
  toc,
  full,
  header,
  children,
}: {
  toc: TOCItemType[];
  full?: boolean;
  header?: { section: Section; title: string; description?: string };
  children: ReactNode;
}) {
  return (
    <DocsPage toc={toc} full={full} slots={slots} breadcrumb={{ enabled: false }}>
      {header && (
        <header className="mb-10 border-b pb-8">
          <div className="max-w-176">
            <Eyebrow index={header.section.index}>{header.section.label}</Eyebrow>
            <h1 className="mt-4 font-heading text-4xl leading-none font-semibold tracking-tight text-balance sm:text-5xl">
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
