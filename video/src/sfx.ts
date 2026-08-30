import { toScene } from "./Capture";
import { SCENES } from "./Main";
import { COLD_FROM } from "./scenes/ColdOpen";
import { CLIPS } from "./scenes/Physics";
import { TYPED } from "./scenes/Component";
import { KEYS_FROM, KEYS_RATE } from "./scenes/Keys";
import { VIEWS_FROM } from "./scenes/Views";
import { SCALE_FROM, SCALE_RATE } from "./scenes/Scale";
import { CK_A, CK_B, CK_RATE } from "./scenes/CommandK";
import { DM_FROM } from "./scenes/DesignMode";
import { THEMES_FROM } from "./scenes/Themes";
import coldOpen from "./markers/cold-open.json";
import failure from "./markers/physics-failure.json";
import keys from "./markers/keys.json";
import views from "./markers/views.json";
import scale from "./markers/scale.json";
import cmdk from "./markers/cmdk.json";
import designMode from "./markers/design-mode.json";
import themes from "./markers/themes.json";

export type Cue = { sfx: string; frame: number; scene: string };

const sceneStart = (id: string): number | null => {
  let f = 0;
  for (const s of SCENES) {
    if (s.id === id) return f;
    f += s.frames;
  }
  return null;
};

/**
 * Every sound-effect cue in the film, as absolute frames. A cue plays only if
 * `public/audio/sfx/<sfx>.mp3` exists, so generate whichever ones you want.
 */
export const cues = (): Cue[] => {
  const out: Cue[] = [];
  const add = (scene: string, sfx: string, local: number) => {
    const start = sceneStart(scene);
    if (start !== null) out.push({ scene, sfx, frame: start + Math.max(0, Math.round(local)) });
  };

  const release = coldOpen.markers.find((m) => m.label === "release")!.frame;
  add("cold-open", "pickup", toScene(coldOpen.markers.find((m) => m.label === "pickup")!.frame, COLD_FROM));
  add("cold-open", "drop", toScene(release, COLD_FROM) + 6);

  add("component", "type", 0);
  add("component", "install-done", TYPED);

  let at = 0;
  for (const c of CLIPS) {
    add("physics", "cut", at);
    if (c.name === "physics-failure") {
      const revert = failure.markers.find((m) => m.label === "revert")!.frame;
      add("physics", "revert", at + (revert - c.from) + 4);
    }
    at += c.to - c.from;
  }

  for (const m of keys.markers) if (m.keys?.length) add("keys", "key", toScene(m.frame, KEYS_FROM, KEYS_RATE));
  for (const m of views.markers) add("views", "whoosh", toScene(m.frame, VIEWS_FROM));
  for (const m of scale.markers) if (m.label === "⌘ K") add("scale", "palette", toScene(m.frame, SCALE_FROM, SCALE_RATE));

  const lenA = toScene(CK_A.to, CK_A.from, CK_RATE);
  for (const m of cmdk.markers) {
    const inA = m.frame < CK_A.to;
    const local = inA ? toScene(m.frame, CK_A.from, CK_RATE) : lenA + toScene(m.frame, CK_B.from, CK_RATE);
    if (m.frame >= CK_A.to && m.frame < CK_B.from) continue;
    add("command-k", m.label === "⌘K" ? "palette" : "key", local);
  }

  add("design-mode", "toggle", toScene(designMode.markers[0].frame, DM_FROM));
  for (const m of themes.markers) add("themes", "tick", toScene(m.frame, THEMES_FROM));
  add("outro", "hit", 26);
  return out.sort((a, b) => a.frame - b.frame);
};
