# kloq launch video — music & voice prompts

Timeline is 30 fps, 1920×1080, ≈ 82 s. Drop audio into `public/audio/` and
the video picks it up automatically — nothing to edit.

| file | what it does |
|---|---|
| `public/audio/music.mp3` | replaces the placeholder Kevin MacLeod track |
| `public/audio/vo/<scene-id>.mp3` | voice-over for that scene; music ducks to 35% underneath it |
| `public/audio/sfx/<name>.mp3` | one sound effect, placed at every cue of that name (see below) |

Scene ids: `cold-open` `component` `physics` `keys` `views` `scale`
`command-k` `design-mode` `themes` `outro`. Design mode is a developer
feature; `INCLUDE_DESIGN_MODE` in `src/Main.tsx` cuts that scene (and its
cues) if it shouldn't be in a customer-facing cut.

## Music prompt

One track, ~80 s, no vocals. Paste into Suno / Udio / Stable Audio:

> Minimal, precise electronic instrumental for a developer-tool launch film.
> 112 BPM, minor key. Opens with a single soft synth pulse and a sub-bass
> heartbeat, almost silent for the first 4 seconds, then a clean, tight drum
> groove with crisp hi-hats enters at 0:08. Warm analog pads, plucked
> arpeggios that feel like a mechanism ticking, no vocals, no big risers.
> Builds in confidence through the middle without getting louder — more
> layers, not more volume. A brief breakdown at 0:52 with just pad and bass,
> then the groove returns for a final 15 seconds and resolves on a held chord
> with a soft tail. Studio-clean, wide stereo, modern, restrained. Think
> Teenage Engineering product film meets a Linear launch video.

Timing cues if the tool takes them: **hit at 0:03** (the cold-open drop
lands), **groove enters 0:08** (install command finishes typing),
**breakdown 0:52–0:58** (design mode), **outro from 1:04**.

If the placeholder ships instead, keep the credit in the description:
"Voxel Revolution" — Kevin MacLeod (incompetech.com), CC BY 4.0.

## Voice-over script

Short. The footage does the talking; the line just names it. Direction: calm,
low, close-mic'd, dry. Full stop at the end of each sentence, no upward
inflection. Anything under 2.5 s is right; under 1.5 s is better.

| scene | line |
|---|---|
| cold-open | *(silence)* |
| component | "One command. The source lands in your repo." |
| physics | "Every interaction, hand-tuned. Say no — it springs back." |
| keys | "Everything has a key." |
| views | "Seven views. One selection." |
| scale | "Ten thousand events. Nine milliseconds a frame." |
| command-k | "Write it in English. Move it in English." |
| design-mode | "For whoever builds with it: Option D. The craft explains itself." |
| themes | "Nineteen themes. All measured." |
| outro | "Put it on your calendar." |

One file per line, named by scene id, 48 kHz, ~300 ms of silence at the
head. The scene never stretches to fit a read — trim the read. There are
no caption cards (`SHOW_CAPTIONS` in `src/Capture.tsx`); keycaps, the perf
stats and the theme chips stay.

## Sound effects

Twelve effects. Generate each as a short, dry, mono-compatible clip (no
reverb tail unless noted) and save it as `public/audio/sfx/<name>.mp3`. Each
one is placed at every cue of that name automatically — you don't position
anything. Times below are where they land (`npx tsx src/print-cues.ts`
reprints them after a re-capture). Skip any you don't want; a missing file
is just silence.

| name | cues | when | prompt |
|---|---|---|---|
| `pickup` | 1 | 0:00 | Soft UI pick-up: a single muted low tap, like lifting a card off a desk. 200 ms. |
| `drop` | 1 | 0:01.4 | A satisfying magnetic snap into place — soft low thud with a tiny click on top, no reverb. 500 ms. |
| `type` | 1 | 0:03.6 | Fast mechanical keyboard typing burst, quiet, 1.2 s, ends cleanly. |
| `install-done` | 1 | 0:05.4 | Minimal two-note success chime, bright but small, like a terminal task finishing. 600 ms. |
| `cut` | 6 | 0:08 – 0:18 | Very short airy whoosh for a hard cut, subtle. 250 ms. |
| `revert` | 1 | 0:19.8 | A rubber band snapping back with a brief shudder — elastic, a little wrong-sounding, no bass. 700 ms. |
| `key` | ~30 | 0:22 – 0:48 | One mechanical keyboard key click, single press, quiet. 100 ms. |
| `whoosh` | 7 | 0:32 – 0:39 | Soft UI swipe, airy, like a page sliding. 400 ms. |
| `palette` | 3 | 0:44, ~0:48, ~0:55 | Tiny pop-open, like a menu appearing — a soft "pk". 250 ms. |
| `toggle` | 1 | 1:01.6 | A switch flipping on with a faint sparkle after it, like a UI mode turning on. 500 ms. |
| `tick` | 28 | 1:09 – 1:16 | An extremely soft, dry tick — a metronome heard from another room. 80 ms. |
| `hit` | 1 | 1:17.2 | A deep, warm sub hit with a short clean tail, cinematic but small. 1 s. |

Levels: project copies are peak-normalised (SFX −10 dBFS, voice −3 dBFS),
`key` and `tick` play at half volume, and `npm run render` masters the
whole mix to −16 LUFS / −1.5 dBTP for web delivery.
