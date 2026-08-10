"use client";

import type { ComponentProps, ReactNode } from "react";
import { Kloq } from "kloq";

import { cn } from "@/lib/utils";

/**
 * A live <Kloq> embedded in a docs page: fixed height, ephemeral store
 * (nothing persists), design-mode hint off so the pin doesn't photobomb the
 * page. Pass children/props exactly as the adjacent code block shows.
 */
export function DocDemo({
  className,
  height = "28rem",
  toolbar = false,
  children,
  ...props
}: ComponentProps<typeof Kloq> & {
  height?: string;
  /** render the stock <Kloq.Toolbar /> — a prop rather than a child because
      server-component pages can't reach statics on a client reference */
  toolbar?: boolean;
  children?: ReactNode;
}) {
  return (
    <div
      className={cn("overflow-hidden rounded-xl border shadow-lg", className)}
      style={{ height }}
    >
      <Kloq persistence={false} designMode={false} {...props}>
        {toolbar ? <Kloq.Toolbar /> : null}
        {children}
      </Kloq>
    </div>
  );
}
