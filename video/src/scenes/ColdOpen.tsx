import React from "react";
import { AbsoluteFill, interpolate, useCurrentFrame } from "remotion";
import { CameraCapture } from "../Capture";
import markers from "../markers/cold-open.json";

const RELEASE = markers.markers.find((m) => m.label === "release")!.frame;
export const COLD_FROM = RELEASE - 36;
const FROM = COLD_FROM;

export const ColdOpen: React.FC = () => {
  const frame = useCurrentFrame();
  const fadeIn = interpolate(frame, [0, 10], [0, 1], { extrapolateRight: "clamp" });
  const fadeOut = interpolate(frame, [88, 100], [1, 0], { extrapolateLeft: "clamp" });
  return (
    <AbsoluteFill style={{ background: "#04050a", opacity: fadeIn * fadeOut }}>
      <CameraCapture name="cold-open" track={markers} from={FROM} zoom={1.55} smooth={0.08} />
      <AbsoluteFill style={{ background: "radial-gradient(70% 70% at 60% 50%, transparent 40%, rgba(4,5,10,0.55) 100%)" }} />
    </AbsoluteFill>
  );
};
