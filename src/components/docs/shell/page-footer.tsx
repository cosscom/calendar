"use client";

import { useMemo } from "react";
import Link from "fumadocs-core/link";
import { usePathname } from "fumadocs-core/framework";
import type { FooterProps } from "fumadocs-ui/layouts/docs/page";
import { useFooterItems } from "fumadocs-ui/utils/use-footer-items";
import { cn } from "@/lib/utils";

const trim = (p: string) => (p.length > 1 && p.endsWith("/") ? p.slice(0, -1) : p);

export function DocsPageFooter({ items, children, className, ...props }: FooterProps) {
  const list = useFooterItems();
  const pathname = usePathname();
  const { previous, next } = useMemo(() => {
    if (items) return items;
    const idx = list.findIndex((item) => trim(item.url) === trim(pathname));
    if (idx === -1) return {};
    return { previous: list[idx - 1], next: list[idx + 1] };
  }, [list, items, pathname]);

  return (
    <footer className={cn("mt-16 border-t", className)} {...props}>
      <div className="grid grid-cols-2 divide-x">
        {previous ? <Cell item={previous} dir="prev" /> : <div />}
        {next && <Cell item={next} dir="next" />}
      </div>
      {children}
    </footer>
  );
}

function Cell({ item, dir }: { item: NonNullable<FooterProps["items"]>["next"] & {}; dir: "prev" | "next" }) {
  return (
    <Link
      href={item.url}
      className={cn("group flex flex-col gap-1.5 py-6", dir === "next" ? "items-end ps-5 text-end" : "pe-5")}
    >
      <span className="font-mono text-xs text-muted-foreground">{dir === "prev" ? "← previous" : "next →"}</span>
      <span className="text-sm font-medium text-foreground underline decoration-transparent underline-offset-4 transition-colors group-hover:decoration-foreground">
        {item.name}
      </span>
    </Link>
  );
}
