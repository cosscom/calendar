import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

export function Steps({ className, ...props }: ComponentProps<"div">) {
  return <div {...props} className={cn("docs-steps", className)} />;
}

export function Step({ className, ...props }: ComponentProps<"div">) {
  return <div {...props} className={cn("docs-step", className)} />;
}
