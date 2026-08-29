import type { ReactNode, Ref } from "react";
import { cn } from "../lib/utils";
import { EASE_OUT, prefersReducedMotion } from "../lib/springs";

// field chrome only appears on hover/focus
export const GHOST_FIELD = cn(
  "border-transparent bg-transparent shadow-none before:hidden dark:bg-transparent",
  "transition-[background-color,border-color] duration-150",
  "hover:border-input hover:bg-background dark:hover:bg-input/32",
  "has-[input:focus-visible,textarea:focus-visible]:border-input",
  "has-[input:focus-visible,textarea:focus-visible]:bg-background",
  "dark:has-[input:focus-visible,textarea:focus-visible]:bg-input/32",
);

export function revealRow(el: HTMLElement | null) {
  if (!el || prefersReducedMotion() || el.dataset.revealed !== undefined) return;
  el.dataset.revealed = "";
  el.animate(
    [
      { opacity: 0, transform: "translateY(-4px)" },
      { opacity: 1, transform: "none" },
    ],
    { duration: 180, easing: EASE_OUT },
  );
}

export function PropertyRow({
  label,
  rowRef,
  children,
}: {
  label: string;
  rowRef?: Ref<HTMLDivElement>;
  children: ReactNode;
}) {
  return (
    <div ref={rowRef} className="flex items-start gap-1">
      <span className="w-16 shrink-0 pt-[5px] ps-2.5 text-[11px] leading-4 text-muted-foreground">
        {label}
      </span>
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}

export function ReadOnlyRow({
  icon,
  children,
}: {
  icon: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="flex items-start gap-2 px-0.5 text-sm text-foreground">
      <span aria-hidden className="mt-0.5 shrink-0 text-muted-foreground [&_svg]:size-4">
        {icon}
      </span>
      <span className="min-w-0 flex-1 break-words">{children}</span>
    </div>
  );
}
