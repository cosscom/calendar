import { Badge, type BadgeProps } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

export { Eyebrow, Pin } from "@/components/site/pin";

export function LiveDot({ className }: { className?: string }) {
  return <span aria-hidden className={cn("size-1.5 shrink-0 rounded-full bg-brand motion-safe:animate-pulse", className)} />;
}

export function Chip({ className, ...props }: BadgeProps) {
  return <Badge variant="secondary" {...props} className={cn("font-mono font-normal text-muted-foreground", className)} />;
}
