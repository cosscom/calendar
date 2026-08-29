# kloq launch video — music & voice prompts

Timeline is 30 fps, 1920×1080, ≈ 78 s. Drop audio into `public/audio/` and
the video picks it up automatically — nothing to edit.

| file | what it does |
|---|---|
| `public/audio/music.mp3` | replaces the placeholder Kevin MacLeod track |
| `public/audio/vo/<scene-id>.mp3` | voice-over for that scene; music ducks to 35% underneath it |

Scene ids: `cold-open` `component` `physics` `keys` `views` `scale`
`command-k` `design-mode` `themes` `outro`.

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

Deliberately sparse — the footage does the talking. Direction for the voice:
calm, low, close-mic'd, dry. No hype, no upward inflection. Pauses are part
of it. Silence where a scene has no line.

| scene | length | line |
|---|---|---|
| cold-open | 3.3 s | *(silence — just the drop)* |
| component | 5 s | "kloq is a calendar. It's also a component. One command, and the whole source lands in your repo." |
| physics | 13 s | "Every interaction is hand-tuned. The point you grab stays under your pointer. Snapping you can see. And when the server says no, it springs back — it doesn't snap." |
| keys | 10 s | "Everything has a key. Create, recolor, nudge, duplicate, undo. Copy an event and it's real i-c-s on your clipboard." |
| views | 8 s | "Seven views, day to year. The selection survives every switch." |
| scale | 8 s | "Ten thousand events in the store. Nine milliseconds a frame — measured, not promised." |
| command-k | 10 s | "Write the event the way you'd say it. Then move it the same way. Work across time zones without shipping a time zone database." |
| design-mode | 8 s | "Option-D. Design mode annotates the craft while you use it — pins, computed styles, and a live feed from the drag engine." |
| themes | 6.3 s | "Fourteen themes, light and dark, every one measured for contrast." |
| outro | 6.7 s | "It announces once, on drop. Put it on your calendar. kloq dot dev." |

Export each line as its own file named after the scene id, 48 kHz mp3 or
wav, ~300 ms of silence at the head. If a read runs long, the scene does not
stretch — trim the read, not the scene.
