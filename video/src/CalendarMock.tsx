import React from "react";
import { EVENT_COLORS, EventColor, Palette } from "./theme";
import { FONT_STACK } from "./ui";

export type MockEvent = {
  id: string;
  title: string;
  day: number; // 0-6, Mon-Sun
  start: number; // hour, e.g. 9.5
  duration: number; // hours
  color: EventColor;
  // transient render state, driven by scenes
  dx?: number;
  dy?: number;
  scale?: number;
  opacity?: number;
  ghost?: boolean;
  selected?: boolean;
  shake?: number; // px horizontal offset
  labelStart?: number; // override the displayed time range
};

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const DATES = [3, 4, 5, 6, 7, 8, 9];

export const CalendarMock: React.FC<{
  palette: Palette;
  events: MockEvent[];
  width: number;
  height: number;
  startHour?: number;
  endHour?: number;
  todayIndex?: number;
  title?: string;
}> = ({
  palette: p,
  events,
  width,
  height,
  startHour = 8,
  endHour = 19,
  todayIndex = 4,
  title = "kloq — Week",
}) => {
  const chromeH = 52;
  const headerH = 64;
  const gutterW = 72;
  const gridH = height - chromeH - headerH;
  const gridW = width - gutterW;
  const colW = gridW / 7;
  const hours = endHour - startHour;
  const hourH = gridH / hours;

  const yFor = (hour: number) => (hour - startHour) * hourH;

  return (
    <div
      style={{
        width,
        height,
        borderRadius: 20,
        background: p.bg,
        border: `1px solid ${p.border}`,
        boxShadow: "0 40px 100px rgba(0,0,0,0.55)",
        overflow: "hidden",
        fontFamily: FONT_STACK,
        position: "relative",
      }}
    >
      {/* window chrome */}
      <div
        style={{
          height: chromeH,
          display: "flex",
          alignItems: "center",
          padding: "0 20px",
          gap: 8,
          borderBottom: `1px solid ${p.border}`,
          background: p.surface,
        }}
      >
        {["#ff5f57", "#febc2e", "#28c840"].map((c) => (
          <div
            key={c}
            style={{ width: 13, height: 13, borderRadius: 7, background: c }}
          />
        ))}
        <div
          style={{
            flex: 1,
            textAlign: "center",
            color: p.subtle,
            fontSize: 15,
            fontWeight: 500,
            marginRight: 55,
          }}
        >
          {title}
        </div>
      </div>

      {/* day headers */}
      <div style={{ display: "flex", height: headerH, marginLeft: gutterW }}>
        {DAYS.map((d, i) => (
          <div
            key={d}
            style={{
              width: colW,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              gap: 8,
              borderLeft: `1px solid ${p.border}`,
            }}
          >
            <span style={{ color: p.subtle, fontSize: 14, fontWeight: 500 }}>
              {d}
            </span>
            <span
              style={{
                color: i === todayIndex ? "#fff" : p.text,
                fontSize: 15,
                fontWeight: 600,
                width: 30,
                height: 30,
                borderRadius: 15,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                background: i === todayIndex ? p.primary : "transparent",
              }}
            >
              {DATES[i]}
            </span>
          </div>
        ))}
      </div>

      {/* grid */}
      <div style={{ position: "relative", height: gridH }}>
        {/* hour lines + labels */}
        {Array.from({ length: hours }, (_, i) => (
          <div key={i}>
            <div
              style={{
                position: "absolute",
                top: i * hourH,
                left: gutterW,
                right: 0,
                borderTop: `1px solid ${p.border}`,
              }}
            />
            <div
              style={{
                position: "absolute",
                top: i * hourH - 9,
                left: 0,
                width: gutterW - 12,
                textAlign: "right",
                color: p.subtle,
                fontSize: 12.5,
                fontVariantNumeric: "tabular-nums",
              }}
            >
              {startHour + i <= 12
                ? `${startHour + i} ${startHour + i < 12 ? "AM" : "PM"}`
                : `${startHour + i - 12} PM`}
            </div>
          </div>
        ))}
        {/* column lines */}
        {Array.from({ length: 7 }, (_, i) => (
          <div
            key={i}
            style={{
              position: "absolute",
              top: 0,
              bottom: 0,
              left: gutterW + i * colW,
              borderLeft: `1px solid ${p.border}`,
            }}
          />
        ))}
        {/* now indicator */}
        <div
          style={{
            position: "absolute",
            top: yFor(11.4),
            left: gutterW + todayIndex * colW,
            width: colW,
            height: 2,
            background: "#ef4444",
            zIndex: 5,
          }}
        >
          <div
            style={{
              position: "absolute",
              left: -4,
              top: -3,
              width: 8,
              height: 8,
              borderRadius: 4,
              background: "#ef4444",
            }}
          />
        </div>

        {/* events */}
        {events.map((e) => {
          const c = EVENT_COLORS[e.color];
          const top = yFor(e.start) + (e.dy ?? 0);
          const left = gutterW + e.day * colW + 4 + (e.dx ?? 0) + (e.shake ?? 0);
          return (
            <div
              key={e.id}
              style={{
                position: "absolute",
                top,
                left,
                width: colW - 8,
                height: e.duration * hourH - 4,
                borderRadius: 8,
                background: e.ghost
                  ? `color-mix(in srgb, ${c} 18%, transparent)`
                  : `color-mix(in srgb, ${c} 26%, ${p.bg})`,
                border: e.ghost
                  ? `1.5px dashed color-mix(in srgb, ${c} 60%, transparent)`
                  : `1px solid color-mix(in srgb, ${c} 55%, transparent)`,
                borderLeft: e.ghost ? undefined : `3.5px solid ${c}`,
                padding: e.duration <= 0.5 ? "2px 10px" : "8px 10px",
                display: "flex",
                flexDirection: "column",
                justifyContent: e.duration <= 0.5 ? "center" : "flex-start",
                opacity: e.opacity ?? 1,
                transform: `scale(${e.scale ?? 1})`,
                boxShadow:
                  (e.scale ?? 1) > 1.01
                    ? "0 18px 40px rgba(0,0,0,0.5)"
                    : "0 2px 6px rgba(0,0,0,0.15)",
                outline: e.selected
                  ? `2px solid ${p.primary}`
                  : undefined,
                outlineOffset: 2,
                zIndex: (e.scale ?? 1) > 1.01 ? 10 : 2,
                overflow: "hidden",
              }}
            >
              <div
                style={{
                  color: `color-mix(in srgb, ${c} 45%, ${p.text})`,
                  fontSize: 14.5,
                  fontWeight: 600,
                  whiteSpace: "nowrap",
                }}
              >
                {e.title}
              </div>
              {e.duration > 0.5 ? (
                <div
                  style={{
                    color: `color-mix(in srgb, ${c} 55%, ${p.subtle})`,
                    fontSize: 12.5,
                    fontVariantNumeric: "tabular-nums",
                  }}
                >
                  {fmtRange(e.labelStart ?? e.start, e.duration)}
                </div>
              ) : null}
            </div>
          );
        })}
      </div>
    </div>
  );
};

const fmtHour = (h: number) => {
  const whole = Math.floor(h);
  const min = Math.round((h - whole) * 60);
  const ampm = whole < 12 ? "AM" : "PM";
  const disp = whole <= 12 ? whole : whole - 12;
  return `${disp}:${min.toString().padStart(2, "0")} ${ampm}`;
};

export const fmtRange = (start: number, duration: number) =>
  `${fmtHour(start)} – ${fmtHour(start + duration)}`;
