import React from "react";
import { useCurrentFrame } from "remotion";
import { Capture, Shade, toScene } from "../Capture";
import { Kinetic, Stage, Window, inLength } from "../kinetic/Kinetic";
import markers from "../markers/themes.json";

const NAMES: Record<string, string> = {
  coss: "Coss", midnight: "Midnight", paper: "Paper", forest: "Forest", ultraviolet: "Ultraviolet", terminal: "Terminal",
  rose: "Rosé", dracula: "Dracula", nord: "Nord", "tokyo-night": "Tokyo Night", catppuccin: "Catppuccin", gruvbox: "Gruvbox",
  solarized: "Solarized", one: "One",
};
export const THEMES_FROM = 8;
const FROM = THEMES_FROM;
const RATE = 1.0;

const WINDOW = inLength("*19* themes", "chars") + 8;
const CARD2 = 110;

export const Themes: React.FC = () => {
  const frame = useCurrentFrame();
  const list = markers.markers as { frame: number; theme: string; dark: boolean; label: string }[];
  let cur = list[0];
  for (const m of list) if (toScene(m.frame, FROM, RATE) <= frame) cur = m;
  const name = NAMES[cur.theme] ?? cur.theme;
  return (
    <Stage>
      <Window at={WINDOW}>
        <Capture name="themes" from={FROM} rate={RATE} />
        <Shade top />
        <div style={{ position: "absolute", right: 56, top: 48, display: "flex", gap: 12, alignItems: "center" }}>
          <div style={{ padding: "10px 20px", borderRadius: 999, background: "rgba(6,7,12,0.75)", border: "1px solid rgba(255,255,255,0.12)", color: "#f4f4f8", fontSize: 30, fontWeight: 600 }}>
            {name}
          </div>
          <div style={{ padding: "10px 16px", borderRadius: 999, background: "rgba(6,7,12,0.75)", border: "1px solid rgba(255,255,255,0.12)", color: "#aab0c2", fontSize: 24 }}>
            {cur.dark ? "dark" : "light"}
          </div>
        </div>
      </Window>
      <Kinetic text="*19* themes" mode="chars" size={170} hold={15} park until={CARD2} />
      <Kinetic text="All *measured.* 4.5:1" mode="words" size={96} weight={600} at={CARD2} hold={40} />
    </Stage>
  );
};
