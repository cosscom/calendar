"use client";

import type { ComponentProps, ReactNode } from "react";
import { Kloq } from "kloq";
import { Dot, Live, LiveFrame, StatusBar, StatusText } from "./ui/live-frame";

const viewLabel = (v: unknown) => (typeof v === "number" ? `${v}-day` : typeof v === "string" ? v : "week");

/** A live <Kloq> in a docs page: ephemeral store, design-mode hint off. */
export function DocDemo({
  className,
  height = "28rem",
  toolbar = false,
  children,
  ...props
}: ComponentProps<typeof Kloq> & {
  height?: string;
  /** the stock <Kloq.Toolbar /> — a prop because server-component pages can't reach statics on a client reference */
  toolbar?: boolean;
  children?: ReactNode;
}) {
  return (
    <LiveFrame data-doc-demo className={className}>
      <StatusBar>
        <StatusText>
          <Live />
          <Dot />
          <span>{viewLabel(props.view ?? props.defaultView)}</span>
          <Dot />
          <span>nothing is saved</span>
        </StatusText>
        <StatusText className="max-sm:hidden">drag anything</StatusText>
      </StatusBar>
      <div className="bg-background" style={{ height }}>
        <Kloq persistence={false} designMode={false} {...props}>
          {toolbar ? <Kloq.Toolbar /> : null}
          {children}
        </Kloq>
      </div>
    </LiveFrame>
  );
}
