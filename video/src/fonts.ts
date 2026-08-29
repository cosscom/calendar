import { continueRender, delayRender, staticFile } from "remotion";

let loaded: Promise<void> | null = null;

/** Inter, the app's own face — so overlays match the captures. */
export const loadFonts = () => {
  if (loaded) return loaded;
  const handle = delayRender("fonts");
  loaded = Promise.all(
    [
      ["Inter-Regular", 400],
      ["Inter-SemiBold", 600],
    ].map(([file, weight]) =>
      new FontFace("Inter", `url(${staticFile(`fonts/${file}.ttf`)})`, { weight: String(weight) })
        .load()
        .then((f) => (document.fonts as unknown as { add: (f: FontFace) => void }).add(f)),
    ),
  ).then(() => continueRender(handle));
  return loaded;
};
