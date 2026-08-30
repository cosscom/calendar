import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";

/**
 * The shared OG card: kloq lockup top-left (the tile reads 4:04, minute hand in
 * now-red), a big Inter SemiBold title, and the site's grid-fragment motif — hour
 * lines, one tinted event block, the red now-line stuck at 4:04 — along the bottom.
 */

export const OG_SIZE = { width: 1200, height: 630 };
export const OG_CONTENT_TYPE = "image/png";

export type OgEventColor = "violet" | "blue" | "emerald" | "amber" | "sky";

const EVENT_COLORS: Record<OgEventColor, { bar: string; tint: string }> = {
  violet: { bar: "#8b5cf6", tint: "rgba(139,92,246,0.12)" },
  blue: { bar: "#3b82f6", tint: "rgba(59,130,246,0.12)" },
  emerald: { bar: "#10b981", tint: "rgba(16,185,129,0.12)" },
  amber: { bar: "#f59e0b", tint: "rgba(245,158,11,0.14)" },
  sky: { bar: "#0ea5e9", tint: "rgba(14,165,233,0.12)" },
};

const ZINC_950 = "#09090b";
const MUTED = "#71717a";
const BORDER = "#e4e4e7";
const RED = "#ef4444";

const loadFont = (file: string) =>
  readFile(join(process.cwd(), "src/assets/fonts", file));

export interface OgCard {
  title: string;
  eyebrow: string;
  event: { label: string; detail: string; color: OgEventColor };
}

export async function ogImage({ title, eyebrow, event }: OgCard) {
  const [regular, semibold] = await Promise.all([
    loadFont("Inter-Regular.ttf"),
    loadFont("Inter-SemiBold.ttf"),
  ]);
  const c = EVENT_COLORS[event.color];

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          backgroundColor: "#ffffff",
          color: ZINC_950,
          fontFamily: "Inter",
          padding: "56px 72px 48px",
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
            <svg width="56" height="56" viewBox="0 0 32 32">
              <rect width="32" height="32" rx="7" fill={ZINC_950} />
              <g fill="none" strokeLinecap="round">
                <circle cx="16" cy="16" r="7.6" stroke="#ffffff" strokeWidth="2.8" />
                <path d="M16 16L19.65 18.28" stroke="#ffffff" strokeWidth="2.6" />
                <path d="M16 16L18.44 10.52" stroke={RED} strokeWidth="2.6" />
              </g>
            </svg>
            <span
              style={{ fontSize: 44, fontWeight: 600, letterSpacing: "-0.02em" }}
            >
              kloq
            </span>
          </div>
          <span style={{ fontSize: 26, color: MUTED }}>{eyebrow}</span>
        </div>

        <div
          style={{
            flex: 1,
            display: "flex",
            alignItems: "center",
            paddingBottom: 24,
          }}
        >
          <span
            style={{
              fontSize: 76,
              fontWeight: 600,
              letterSpacing: "-0.03em",
              lineHeight: 1.08,
              maxWidth: 1000,
            }}
          >
            {title}
          </span>
        </div>

        <div
          style={{
            display: "flex",
            position: "relative",
            height: 200,
            borderRadius: 20,
            border: `2px solid ${BORDER}`,
            backgroundColor: "#ffffff",
            overflow: "hidden",
          }}
        >
          <div
            style={{
              position: "absolute",
              left: 0,
              right: 0,
              top: 56,
              height: 2,
              backgroundColor: BORDER,
            }}
          />
          <div
            style={{
              position: "absolute",
              left: 0,
              right: 0,
              top: 148,
              height: 2,
              backgroundColor: BORDER,
            }}
          />
          <span
            style={{
              position: "absolute",
              left: 20,
              top: 42,
              fontSize: 20,
              fontWeight: 600,
              color: MUTED,
              backgroundColor: "#ffffff",
              padding: "0 6px",
            }}
          >
            4 PM
          </span>
          <span
            style={{
              position: "absolute",
              left: 20,
              top: 134,
              fontSize: 20,
              fontWeight: 600,
              color: MUTED,
              backgroundColor: "#ffffff",
              padding: "0 6px",
            }}
          >
            5 PM
          </span>

          <div
            style={{
              position: "absolute",
              left: 130,
              right: 44,
              top: 74,
              height: 100,
              display: "flex",
              flexDirection: "column",
              justifyContent: "center",
              gap: 6,
              borderRadius: 12,
              backgroundColor: c.tint,
              paddingLeft: 26,
            }}
          >
            <div
              style={{
                position: "absolute",
                left: 8,
                top: 8,
                bottom: 8,
                width: 6,
                borderRadius: 999,
                backgroundColor: c.bar,
              }}
            />
            <span style={{ fontSize: 27, fontWeight: 600 }}>{event.label}</span>
            <span style={{ fontSize: 22, color: MUTED }}>{event.detail}</span>
          </div>

          <div
            style={{
              position: "absolute",
              left: 108,
              right: 0,
              top: 70,
              height: 3,
              backgroundColor: RED,
            }}
          />
          <div
            style={{
              position: "absolute",
              left: 102,
              top: 65,
              width: 13,
              height: 13,
              borderRadius: 999,
              backgroundColor: RED,
            }}
          />
          <span
            style={{
              position: "absolute",
              right: 20,
              top: 38,
              fontSize: 20,
              fontWeight: 600,
              color: RED,
            }}
          >
            4:04
          </span>
        </div>
      </div>
    ),
    {
      ...OG_SIZE,
      fonts: [
        { name: "Inter", data: regular, weight: 400 },
        { name: "Inter", data: semibold, weight: 600 },
      ],
    },
  );
}
