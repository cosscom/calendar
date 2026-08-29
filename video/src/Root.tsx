import React from "react";
import { Composition } from "remotion";
import { Main, TOTAL } from "./Main";

export const Root: React.FC = () => {
  return (
    <Composition
      id="kloq-launch"
      component={Main}
      durationInFrames={TOTAL}
      fps={30}
      width={1920}
      height={1080}
    />
  );
};
