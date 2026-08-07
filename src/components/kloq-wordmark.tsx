/**
 * The kloq lockup: the clock-tile mark (same drawing as the favicon) beside
 * "kloq" set in Inter SemiBold with tight tracking, pre-converted to outline
 * paths so it renders identically with or without webfonts.
 *
 * Both pieces ride `currentColor`; the clock inside the tile is stroked with
 * `var(--background)` so the tile inverts cleanly across themes.
 */
export function KloqWordmark({ className }: { className?: string }) {
  return (
    <span className={`inline-flex items-center gap-1.5 ${className ?? ""}`}>
      <svg viewBox="0 0 32 32" aria-hidden className="h-full w-auto">
        <rect width="32" height="32" rx="7" fill="currentColor" />
        <g fill="none" stroke="var(--background)" strokeLinecap="round">
          <circle cx="16" cy="16" r="7.4" strokeWidth="2.8" />
          <path d="M16 16v-4.4" strokeWidth="2.5" />
          <path d="M16 16h3.6" strokeWidth="2.5" />
        </g>
      </svg>
      {/* "kloq" — Inter var wght 600, tracking -0.02em, outlined via fontkit */}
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
        <path
          transform="translate(81 99.2) scale(0.05 -0.05)"
          d="M623 -23Q460 -23 340 49.5Q220 122 154.5 251.5Q89 381 89 553Q89 727 154.5 857.5Q220 988 340 1060Q460 1132 623 1132Q787 1132 907 1060Q1027 988 1092.5 857.5Q1158 727 1158 553Q1158 381 1092.5 251.5Q1027 122 907 49.5Q787 -23 623 -23ZM623 188Q714 188 774.5 237Q835 286 864.5 369Q894 452 894 554Q894 657 864.5 740Q835 823 774.5 872Q714 921 623 921Q532 921 472.5 872Q413 823 383.5 740.5Q354 658 354 554Q354 452 383.5 369Q413 286 472.5 237Q532 188 623 188Z"
        />
        <path
          transform="translate(141.31 99.2) scale(0.05 -0.05)"
          d="M1141 -418L881 -418L881 177L870 177Q850 137 811.5 91Q773 45 710 12.5Q647 -20 550 -20Q418 -20 313.5 47.5Q209 115 149 244Q89 373 89 557Q89 743 150.5 871.5Q212 1000 316.5 1066Q421 1132 549 1132Q649 1132 712.5 1098.5Q776 1065 813.5 1019Q851 973 870 933L886 933L886 1118L1141 1118ZM621 194Q706 194 765 239.5Q824 285 855 367Q886 449 886 558Q886 667 855.5 747.5Q825 828 765.5 873Q706 918 621 918Q533 918 474 871.5Q415 825 385 743.5Q355 662 355 558Q355 454 385 371.5Q415 289 474.5 241.5Q534 194 621 194Z"
        />
        </g>
      </svg>
    </span>
  );
}
