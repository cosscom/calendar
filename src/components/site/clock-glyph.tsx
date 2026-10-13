import { cn } from "@/lib/utils";

/** The wordmark's clock-for-an-"o" at display size, reading 4:04. Sized in em by the caller's font size. */
export function ClockGlyph({ hand = "still", className }: { hand?: "still" | "sweep" | "tick"; className?: string }) {
  return (
    <svg viewBox="0 0 32 32" aria-hidden className={cn("mx-[0.04em] inline-block h-[0.74em] w-auto", className)}>
      <g fill="none" strokeLinecap="round">
        <circle cx="16" cy="16" r="13.8" stroke="currentColor" strokeWidth="4.3" />
        <path d="M16 16L21.5 19.4" stroke="currentColor" strokeWidth="3.4" />
        <path
          d="M16 16L19.7 7.7"
          strokeWidth="3.4"
          className={cn("origin-center stroke-brand", hand === "sweep" && "landing-sweep", hand === "tick" && "landing-tick")}
        />
      </g>
    </svg>
  );
}
