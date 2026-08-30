import { ImageResponse } from "next/og";

export const size = { width: 180, height: 180 };
export const contentType = "image/png";

// The clock-"o" mark from the wordmark, scaled up from icon.svg's 32-grid
// (×5.625). Satori has no SVG stroke primitives, so the ring is a border and
// each hand is a rounded rect pinned at the centre and rotated into place —
// 4:04, the house time, minute hand in now-red.
const S = 5.625;
const C = 16 * S;
const hand = (length: number, width: number, deg: number, color: string) => ({
  position: "absolute" as const,
  left: C - width / 2,
  top: C - length,
  width,
  height: length + width / 2,
  background: color,
  borderRadius: width / 2,
  transformOrigin: `${width / 2}px ${length}px`,
  transform: `rotate(${deg}deg)`,
});

export default function AppleIcon() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          background: "#171717",
          position: "relative",
        }}
      >
        <div
          style={{
            position: "absolute",
            left: C - 7.6 * S - 1.4 * S,
            top: C - 7.6 * S - 1.4 * S,
            width: (7.6 + 1.4) * 2 * S,
            height: (7.6 + 1.4) * 2 * S,
            border: `${2.8 * S}px solid #fafafa`,
            borderRadius: "50%",
          }}
        />
        <div style={hand(4.3 * S, 2.6 * S, 122, "#fafafa")} />
        <div style={hand(6 * S, 2.6 * S, 24, "#ef4444")} />
      </div>
    ),
    { ...size },
  );
}
