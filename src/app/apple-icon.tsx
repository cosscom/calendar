import { ImageResponse } from "next/og";

export const size = { width: 180, height: 180 };
export const contentType = "image/png";

// The clock-"o" mark from the wordmark, scaled up from icon.svg's 32-grid
// (×5.625). Satori has no SVG stroke primitives, so the circle is a border
// and the hands are rounded rects.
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
            left: 40.5,
            top: 40.5,
            width: 99,
            height: 99,
            border: "16px solid #fafafa",
            borderRadius: "50%",
          }}
        />
        {/* minute hand: center up */}
        <div
          style={{
            position: "absolute",
            left: 83,
            top: 58,
            width: 14,
            height: 39,
            background: "#fafafa",
            borderRadius: 7,
          }}
        />
        {/* hour hand: center right — 3:00 */}
        <div
          style={{
            position: "absolute",
            left: 83,
            top: 83,
            width: 34,
            height: 14,
            background: "#fafafa",
            borderRadius: 7,
          }}
        />
      </div>
    ),
    { ...size },
  );
}
