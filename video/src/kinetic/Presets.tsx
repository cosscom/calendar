import React from "react";
import { AbsoluteFill, Sequence } from "remotion";
import { Kinetic, Mode, Stage } from "./Kinetic";
import { loadFonts } from "../fonts";

type Card = { text: string; mode: Mode; size?: number; mono?: boolean; caret?: "_" | "|"; align?: "center" | "left"; weight?: 400 | 600 | 800; park?: boolean };

/** Every card in AE-SCRIPT.md, in order. */
export const CARDS: Card[] = [
  { text: "*kloq*", mode: "words", size: 180 },
  { text: "npx shadcn@latest add @kloq/kloq", mode: "type", mono: true, size: 64 },
  { text: "*One command.*\nThe source lands in your repo.", mode: "words", size: 84 },
  { text: "Hand-tuned", mode: "chars", size: 190 },
  { text: "*\\**say no", mode: "chars", size: 150 },
  { text: "it springs back.", mode: "words", size: 96, weight: 600 },
  { text: "Everything\nhas\na *key.*", mode: "lines", size: 150, align: "left" },
  { text: "~50 bindings. *Remappable.*", mode: "words", size: 84, weight: 600 },
  { text: "7 views", mode: "type", caret: "|", size: 140 },
  { text: "*One* selection.", mode: "slide", size: 150 },
  { text: "*10,000* events", mode: "chars", size: 160 },
  { text: "9 ms a frame", mode: "fade", size: 72, weight: 600 },
  { text: "lunch with sam tue 12:30", mode: "type", mono: true, size: 64 },
  { text: "Move it *✨* in English", mode: "words", size: 96 },
  { text: "⌥ D", mode: "slide", mono: true, size: 180 },
  { text: "The craft *explains itself.*", mode: "words", size: 96, weight: 600 },
  { text: "*19* themes", mode: "chars", size: 170 },
  { text: "All *measured.* 4.5:1", mode: "words", size: 96, weight: 600 },
  { text: "PUT IT ON\nYOUR\n*CALENDAR*", mode: "lines", size: 150 },
  { text: "kloq.dev", mode: "fade", size: 110, weight: 600 },
];

export const CARD_FRAMES = 90;

export const Presets: React.FC = () => {
  loadFonts();
  return (
    <Stage>
      {CARDS.map((c, i) => (
        <Sequence key={i} from={i * CARD_FRAMES} durationInFrames={CARD_FRAMES}>
          <Kinetic {...c} hold={30} />
        </Sequence>
      ))}
    </Stage>
  );
};
