import Link from "next/link";
import { Button } from "@/components/ui/button";
import { KloqWordmark } from "@/components/kloq-wordmark";

/**
 * 404 — around here it's always 4:04. The tile is the favicon mark with its
 * hands at 4:04; the minute hand keeps trying to tick to 4:05 and snaps
 * back, because time doesn't move on pages that don't exist.
 */
export default function NotFound() {
  return (
    <div className="flex flex-1 flex-col">
      <style>{`
        @keyframes kloq-stuck-tick {
          0%, 86% { transform: rotate(0deg); }
          88%, 96% { transform: rotate(6deg); }
          98%, 100% { transform: rotate(0deg); }
        }
      `}</style>

      <header className="p-4">
        <Link href="/" className="inline-block text-foreground">
          <KloqWordmark className="h-5" />
        </Link>
      </header>

      <main className="flex flex-1 flex-col items-center justify-center gap-8 px-6 pb-24 text-center">
        <svg viewBox="0 0 32 32" aria-hidden className="size-20 text-foreground">
          <rect width="32" height="32" rx="7" fill="currentColor" />
          <g fill="none" stroke="var(--background)" strokeLinecap="round">
            <circle cx="16" cy="16" r="7.4" strokeWidth="2.8" />
            {/* minute hand at :04, forever re-attempting :05 */}
            <path
              d="M16 16l1.8-4"
              strokeWidth="2.5"
              style={{
                transformOrigin: "16px 16px",
                animation: "kloq-stuck-tick 5s ease-in-out infinite",
              }}
            />
            {/* hour hand just past 4 */}
            <path d="M16 16l3 2" strokeWidth="2.5" />
          </g>
        </svg>

        <div className="flex flex-col items-center gap-3">
          <h1 className="font-heading text-7xl font-semibold tracking-tight">
            <span className="sr-only">404 — page not found</span>
            <span aria-hidden>4:04</span>
          </h1>
          <p className="max-w-sm text-balance text-muted-foreground">
            This page isn&apos;t on the calendar. It may have been moved,
            declined, or never scheduled in the first place.
          </p>
        </div>

        <div className="flex w-full max-w-xs flex-col items-stretch gap-2 rounded-lg border-l-2 border-primary bg-accent px-3.5 py-2.5 text-left text-sm">
          <span className="font-medium line-through opacity-60">
            {"This page"}
          </span>
          <span className="text-xs text-muted-foreground">
            4:04 PM — whenever · declined by the server
          </span>
        </div>

        <Button render={<Link href="/" />}>Back to today</Button>
      </main>
    </div>
  );
}
