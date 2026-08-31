import Link from "next/link";
import { Button } from "@/components/ui/button";
import { HANDS, KloqWordmark } from "@/components/kloq-wordmark";

/**
 * 404 — around here it's always 4:04. The zero in the giant "4:04" is a
 * clock face reading 4:04 (the same visual trick as the wordmark's "o"),
 * and below it a slice of the week grid shows the now-line stuck at 4:04
 * beside a ghost of the page that never made it onto the calendar. The
 * minute hand keeps trying to tick to 4:05 and snaps back.
 */

function ClockZero() {
  // ring proportions match Inter SemiBold's stem weight (~13.5% of cap)
  return (
    <svg
      viewBox="0 0 32 32"
      aria-hidden
      style={{ height: "0.72em", width: "auto" }}
      className="mx-[0.03em]"
    >
      <g fill="none" strokeLinecap="round">
        <circle cx="16" cy="16" r="13.8" stroke="currentColor" strokeWidth="4.3" />
        <path
          d="M16 16l3.5-7.8"
          stroke={HANDS.red}
          strokeWidth="3.4"
          style={{
            transformOrigin: "16px 16px",
            animation: "kloq-stuck-tick 5s ease-in-out infinite",
          }}
        />
        <path d="M16 16l5.8 3.9" stroke="currentColor" strokeWidth="3.4" />
      </g>
    </svg>
  );
}

function GridFragment() {
  return (
    <div className="w-full max-w-sm overflow-hidden rounded-xl border bg-card text-left shadow-(--shadow-lg)">
      <div className="relative h-36">
        {/* hour rows */}
        <div className="absolute inset-x-0 top-8 border-t" />
        <div className="absolute inset-x-0 top-24 border-t" />
        <span className="absolute left-2 top-8 -translate-y-1/2 bg-card px-1 text-[10px] font-medium text-muted-foreground">
          4 PM
        </span>
        <span className="absolute left-2 top-24 -translate-y-1/2 bg-card px-1 text-[10px] font-medium text-muted-foreground">
          5 PM
        </span>

        {/* the ghost of the page that was never scheduled — it starts at
            4:04 and runs off the bottom of the card, because it never ends */}
        <div className="absolute left-14 right-4 top-[46px] -bottom-px rounded-t-md border border-b-0 border-dashed border-muted-foreground/40 bg-accent/50 px-3 py-1.5 opacity-60">
          <span className="text-xs font-medium line-through">This page</span>
          <span className="block text-[10px] text-muted-foreground">
            4:04 PM — whenever · declined by the server
          </span>
        </div>

        {/* now-line, stuck at 4:04 */}
        <div className="absolute inset-x-0 top-[45px]">
          <div className="absolute left-12 right-0 h-px bg-red-500" />
          <div className="absolute left-12 top-1/2 size-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-red-500" />
          <span className="absolute right-2 -top-0.5 -translate-y-full text-[9px] font-semibold text-red-500">
            4:04
          </span>
        </div>
      </div>
    </div>
  );
}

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
        <h1 className="font-heading leading-none tracking-tight">
          <span className="sr-only">404 — page not found</span>
          <span
            aria-hidden
            className="inline-flex items-center text-[7rem] font-semibold sm:text-[10rem]"
          >
            4:
            <ClockZero />4
          </span>
        </h1>

        <p className="max-w-sm text-balance text-muted-foreground">
          This page isn&apos;t on the calendar. It may have been moved,
          declined, or never scheduled in the first place.
        </p>

        <GridFragment />

        <Button render={<Link href="/" />}>Back to today</Button>
      </main>
    </div>
  );
}
