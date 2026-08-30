/**
 * The kloq lockup: the clock tile (same drawing as the favicon) beside "kloq" set in Inter
 * SemiBold with tight tracking, pre-converted to outline paths so it renders identically
 * with or without webfonts — except the o, which is the clock itself.
 *
 * Both clocks read 4:04, the house time (the 404 page is stuck at it, the outro books it),
 * with the minute hand in now-line red. The tile rides `currentColor` and strokes with
 * `var(--background)`, so it inverts cleanly across themes.
 */

/** Hands for a clock at (cx, cy): hour toward four, minute four past. */
export const HANDS = {
  hour: { dx: 0.848, dy: 0.53 }, // 122° from twelve
  minute: { dx: 0.407, dy: -0.914 }, // 24° from twelve
  red: "#ef4444",
} as const;

export function KloqMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" aria-hidden className={className}>
      <rect width="32" height="32" rx="7" fill="currentColor" />
      <g fill="none" strokeLinecap="round">
        <circle cx="16" cy="16" r="7.6" stroke="var(--background)" strokeWidth="2.8" />
        <path d="M16 16L19.65 18.28" stroke="var(--background)" strokeWidth="2.6" />
        <path d="M16 16L18.44 10.52" stroke={HANDS.red} strokeWidth="2.6" />
      </g>
    </svg>
  );
}

export function KloqWordmark({ className }: { className?: string }) {
  return (
    <span className={`inline-flex items-center gap-1.5 ${className ?? ""}`}>
      <KloqMark className="h-full w-auto" />
      {/* "kloq" — Inter var wght 600, tracking -0.02em, outlined via fontkit; the o is drawn */}
      {/* height/translate pair is optical: sized so the type's presence
          matches the tile, nudged down so the ascender–descender block
          centers against it rather than the x-height band alone */}
      <svg
        viewBox="0 22 205.21 101"
        role="img"
        aria-label="kloq"
        fill="currentColor"
        style={{ height: "80%", overflow: "visible" }}
      >
        <g transform="translate(0 5)">
        <path
          transform="translate(0 99.2) scale(0.05 -0.05)"
          d="M376 352L376 667L417 667L820 1118L1125 1118L631 567L577 567ZM138 0L138 1490L398 1490L398 0ZM839 0L473 509L649 693L1151 0Z"
        />
        <path
          transform="translate(56.25 99.2) scale(0.05 -0.05)"
          d="M398 1490L398 0L138 0L138 1490Z"
        />
        {/* the o: a ring on the glyph's own centre and outer radius, hands at 4:04 */}
        <g fill="none" strokeLinecap="round">
          <circle cx="112.15" cy="71.5" r="23.3" stroke="currentColor" strokeWidth="11" />
          <path d="M112.15 71.5L121.5 77.3" stroke="currentColor" strokeWidth="8" />
          <path d="M112.15 71.5L118.5 57.3" stroke={HANDS.red} strokeWidth="8" />
        </g>
        <path
          transform="translate(141.31 99.2) scale(0.05 -0.05)"
          d="M1141 -418L881 -418L881 177L870 177Q850 137 811.5 91Q773 45 710 12.5Q647 -20 550 -20Q418 -20 313.5 47.5Q209 115 149 244Q89 373 89 557Q89 743 150.5 871.5Q212 1000 316.5 1066Q421 1132 549 1132Q649 1132 712.5 1098.5Q776 1065 813.5 1019Q851 973 870 933L886 933L886 1118L1141 1118ZM621 194Q706 194 765 239.5Q824 285 855 367Q886 449 886 558Q886 667 855.5 747.5Q825 828 765.5 873Q706 918 621 918Q533 918 474 871.5Q415 825 385 743.5Q355 662 355 558Q355 454 385 371.5Q415 289 474.5 241.5Q534 194 621 194Z"
        />
        </g>
      </svg>
    </span>
  );
}
