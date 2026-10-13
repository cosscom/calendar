"use client";

import type { ComponentProps, CSSProperties } from "react";
import { useDocsLayout } from "fumadocs-ui/layouts/docs";
import { cn } from "@/lib/utils";
import { DocsTopBar } from "./top-bar";

const GRID = `"sidebar sidebar header toc toc"
"sidebar sidebar toc-popover toc toc"
"sidebar sidebar main toc toc" 1fr / minmax(min-content, 1fr) var(--fd-sidebar-col) minmax(0, calc(var(--fd-layout-width, 100rem) - var(--fd-sidebar-width) - var(--fd-toc-width))) var(--fd-toc-width) minmax(min-content, 1fr)`;

/* The top bar sits above fumadocs' grid as its "banner", so every sticky slot
   (sidebar, TOC, mobile TOC popover) already offsets itself by --fd-docs-row-1. */
export function DocsContainer({ className, style, children, ...props }: ComponentProps<"div">) {
  const { slots } = useDocsLayout();
  const { collapsed } = slots.sidebar.useSidebar();
  return (
    <>
      <DocsTopBar />
      <div
        id="nd-docs-layout"
        data-sidebar-collapsed={collapsed}
        {...props}
        style={
          {
            gridTemplate: GRID,
            "--fd-banner-height": "3.5rem",
            "--fd-docs-row-1": "var(--fd-banner-height)",
            "--fd-docs-row-2": "calc(var(--fd-docs-row-1) + var(--fd-header-height))",
            "--fd-docs-row-3": "calc(var(--fd-docs-row-2) + var(--fd-toc-popover-height))",
            "--docs-pane-height": "calc(var(--fd-docs-height) - var(--fd-docs-row-1))",
            "--fd-sidebar-col": collapsed ? "0px" : "var(--fd-sidebar-width)",
            ...style,
          } as CSSProperties
        }
        className={cn(
          "grid min-h-(--docs-pane-height) overflow-x-clip [--fd-docs-height:100dvh] [--fd-header-height:0px] [--fd-sidebar-width:0px] [--fd-toc-popover-height:0px] [--fd-toc-width:0px]",
          className,
        )}
      >
        {children}
      </div>
    </>
  );
}
