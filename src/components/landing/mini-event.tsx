import type { ReactNode, Ref } from "react";
import { cn } from "@/lib/utils";

/**
 * A static replica of the package's event block — same anatomy (tint
 * background, inset rounded accent bar, xs title) so the landing's mock
 * calendars read as the real thing. Positioning comes in via className.
 */

export type MiniEventColor =
  | "blue"
  | "violet"
  | "sky"
  | "amber"
  | "emerald"
  | "rose";

const COLORS: Record<MiniEventColor, { tint: string; bar: string }> = {
  blue: { tint: "bg-blue-500/12 dark:bg-blue-400/16", bar: "bg-blue-500 dark:bg-blue-400" },
  violet: { tint: "bg-violet-500/12 dark:bg-violet-400/16", bar: "bg-violet-500 dark:bg-violet-400" },
  sky: { tint: "bg-sky-500/12 dark:bg-sky-400/16", bar: "bg-sky-500 dark:bg-sky-400" },
  amber: { tint: "bg-amber-500/12 dark:bg-amber-400/16", bar: "bg-amber-500 dark:bg-amber-400" },
  emerald: { tint: "bg-emerald-500/12 dark:bg-emerald-400/16", bar: "bg-emerald-500 dark:bg-emerald-400" },
  rose: { tint: "bg-rose-500/12 dark:bg-rose-400/16", bar: "bg-rose-500 dark:bg-rose-400" },
};

export function MiniEvent({
  color,
  title,
  time,
  className,
  children,
  ref,
  ...rest
}: {
  color: MiniEventColor;
  title: string;
  time?: string;
  className?: string;
  children?: ReactNode;
  ref?: Ref<HTMLDivElement>;
} & React.HTMLAttributes<HTMLDivElement>) {
  const c = COLORS[color];
  return (
    <div
      {...rest}
      ref={ref}
      className={cn("rounded-md py-1 pl-2.5 pr-2", c.tint, className)}
    >
      <span
        aria-hidden
        className={cn("absolute inset-y-1 left-1 w-0.75 rounded-full", c.bar)}
      />
      <span className="block truncate text-xs font-medium">{title}</span>
      {time && (
        <span className="block truncate text-[10px] text-muted-foreground">
          {time}
        </span>
      )}
      {children}
    </div>
  );
}
