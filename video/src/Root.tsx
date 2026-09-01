import React from "react";
import { Composition, Folder } from "remotion";
import { AbsoluteFill } from "remotion";
import { Main, SCENES, TOTAL } from "./Main";
import { AssetReel, REEL_SCENES, REEL_TOTAL } from "./AssetReel";
import { loadFonts } from "./fonts";
import { FONT_STACK } from "./ui";
import { CARDS, CARD_FRAMES, Presets } from "./kinetic/Presets";
import { Launch35, LAUNCH_35_FRAMES } from "./launch35/Launch35";

const solo = (C: React.FC): React.FC => () => {
  loadFonts();
  return (
    <AbsoluteFill style={{ fontFamily: FONT_STACK }}>
      <C />
    </AbsoluteFill>
  );
};

export const Root: React.FC = () => (
  <>
    <Composition id="kloq-launch" component={Main} durationInFrames={TOTAL} fps={30} width={1920} height={1080} />
    <Composition id="KloqLaunch35" component={Launch35} durationInFrames={LAUNCH_35_FRAMES} fps={30} width={1920} height={1080} />
    <Composition id="asset-reel" component={AssetReel} durationInFrames={REEL_TOTAL} fps={30} width={1920} height={1080} />
    <Composition id="presets" component={Presets} durationInFrames={CARDS.length * CARD_FRAMES} fps={30} width={1920} height={1080} />
    <Folder name="reel">
      {REEL_SCENES.map((s) => (
        <Composition key={s.id} id={s.id} component={solo(s.C)} durationInFrames={s.frames} fps={30} width={1920} height={1080} />
      ))}
    </Folder>
    <Folder name="scenes">
      {SCENES.map((s) => (
        <Composition key={s.id} id={s.id} component={solo(s.C)} durationInFrames={s.frames} fps={30} width={1920} height={1080} />
      ))}
    </Folder>
  </>
);
