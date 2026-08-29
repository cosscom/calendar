# kloq launch video

Remotion, ~78 s, 1920×1080 @ 30 fps. Every calendar shot is the real
component, captured frame-by-frame from the running demo — not a mock.

```bash
npm run studio                                   # live-edit
npm run render                                   # render + loudness master → out/kloq-launch.mp4
```

## Layout

- `src/Main.tsx` — the scene list and audio wiring (music + optional per-scene VO)
- `src/scenes/` — one file per scene, in order: ColdOpen → Component →
  Physics → Keys → Views → Scale → CommandK → DesignMode → Themes → Outro
- `src/Capture.tsx` — `<Capture>` (trimmed/zoomed capture), `<ChordOverlay>`
  (keycaps driven by capture markers), `<Caption>`, `<Shade>`
- `src/markers/*.json` — per-capture frame markers the scenes sync to
- `public/captures/*.mp4` — the captures (generated, see below)
- `src/sfx.ts` — sound-effect cue table derived from the markers; `npx tsx src/print-cues.ts` lists it
- `PROMPTS.md` — music prompt, voice-over script, sound-effect prompts; where to drop the audio

## Re-capturing the app

Captures are deterministic: `capture/harness.mjs` drives the real `/demo`
in headless Chromium with a faked clock (Playwright `page.clock`) and steps
every Web Animations spring by hand, so each screenshot is one exact frame.
Slow motion is `s.slowmo(n)`. A dev server must be up on :3000.

Captures are 1280×720 CSS px at 2× (2560×1440 video) so Remotion can zoom
without going soft. Headless has no pointer, so the harness logs the mouse
per frame into the markers file and `<CameraCapture>` draws the cursor in
post — and uses the same log to pan/zoom with the gesture. Pointer-driven
scenes (cold open, physics, keys) record on the 3-day view (`view: "3"`)
so event blocks fill the frame.

```bash
# from the repo root
node video/capture/cold-open.mjs          # one capture
node video/capture/physics.mjs weld       # one physics clip
./video/capture/run-all.sh keys views     # several
node video/capture/perf.mjs 10000         # real-clock frame timings → src/markers/perf.json
npm run cues                              # (in video/) sound-effect cue times
./video/capture/sheet.sh keys 4x3 12      # contact sheet to eyeball a capture
```

Each script writes `public/captures/<name>.mp4` and `src/markers/<name>.json`.

## Music

Placeholder: "Voxel Revolution" by Kevin MacLeod (incompetech.com),
CC BY 4.0 — keep the credit wherever it's published. Drop
`public/audio/music.mp3` to replace it.
