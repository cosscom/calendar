# kloq launch video — After Effects text script

Template: Envato "Text Animation Kit" (20 presets, ~2 s each, dark grid, one accent).
Target: ~75 s, 1920×1080 @ 30 fps. Every calendar shot is a real capture from
`public/captures/`; the text presets sit between/over them.

Rules that keep text, VO and footage in sync:

- **Card = the noun, VO = the sentence.** The card never repeats the VO
  word-for-word; it lands the 1–3 words the ear should catch.
- **Card lands on the VO's stressed word.** Time the preset's "settle" frame to
  the stressed syllable, not the start of the line.
- **Card in → cut to capture → VO finishes over the capture.** Text never
  covers a capture for more than ~1 s.
- Accent colour: use it once per scene, on the word that carries the number or
  the verb. Everything else white.
- Numbers as digits on screen ("19", "10,000", "9 ms"), spelled out in VO.

AE comp names are from the Preview comp's layer stack; the number in parentheses is the kit's order in the preview video (01 = "Text animation
kit", 12 = "Joy in MON_" typewriter, 15 = stacked "TRUE POWER OF WORDS", 19 =
"IDEAS DON'T SLEEP", 20 = "Thank you for watching").

| t (s) | scene | AE comp | on-screen text | VO (calm, low, dry) | footage / audio |
|---|---|---|---|---|---|
| 0.0 | cold-open | C_Main 16 (word-by-word colour) | **kloq** | *(silence)* | `cold-open.mp4` — card pickup. SFX `pickup` |
| 1.4 | cold-open | — | — | — | drop lands. SFX `drop`. Music hit at 0:03 |
| 3.3 | component | C_Main 13 (typewriter + cursor) | `npx shadcn@latest add @kloq/kloq` | — | types over black. Second use of C_Main 13 at 48.0 — duplicate the *comp* in Project (Cmd+D), not the layer. SFX `type`, `install-done` at 5.4 |
| 5.6 | component | C_Main 02 (words at the right time) | **One command.** *The source lands in your repo.* | "One command. The source lands in your repo." | cut to file tree / component landing. Groove enters 8.0 |
| 8.3 | physics | C_Main 07 (heavy bold) | **Hand-tuned** | "Every interaction, hand-tuned." | `physics-create`, `physics-resize`, `physics-align`, `physics-weld` — 6 hard cuts, SFX `cut` |
| 17.5 | physics | C_Main 10 (*PROMOTES* asterisk reveal) | \*say no | "Say no —" | `physics-failure.mp4` starts |
| 19.8 | physics | C_Main 19 (question, soft) | it springs back. | "— it springs back." | the revert. SFX `revert` |
| 22.0 | keys | C_Main 08 (stacked full-screen) | **Everything**<br>**has**<br>**a key.** | "Everything has a key." | `keys.mp4` with keycap overlay; ~30 × SFX `key` |
| 28.0 | keys | C_Main 03 ("now" fade-in) | ~50 bindings. **Remappable.** | — | keycaps continue |
| 32.0 | views | C_Main 12 (typed + caret) | 7 views\| | "Seven views." | `views.mp4`, 7 × SFX `whoosh` |
| 36.0 | views | C_Main 14 (single word, clean) | **One selection.** | "One selection." | selection carries across views |
| 40.0 | scale | C_Main 01 (char-by-char) | **10,000** events | "Ten thousand events." | `scale.mp4` + perf stats |
| 44.0 | scale | C_Main 05 (small, centred) | 9 ms a frame | "Nine milliseconds a frame." | stats settle on the number |
| 48.0 | command-k | C_Main 13 (typewriter) | `lunch with sam tue 12:30\|` | "Write it in English." | `cmdk.mp4` — the palette opens. SFX `palette` |
| 52.0 | command-k | C_Main 17 (magic ✨ word) | Move it ✨ in English | "Move it in English." | the event moves from a typed command |
| 56.0 | design-mode | C_Main 04 (single-word slide) | ⌥ D | "For whoever builds with it: Option D." | `design-mode.mp4`; breakdown 0:52–0:58. SFX `toggle` |
| 60.0 | design-mode | C_Main 15 (sentence + accent) | The craft **explains itself.** | "The craft explains itself." | overlay pins and tokens |
| 64.0 | themes | C_Main 06 (celebration) | **19 themes** | "Nineteen themes." | `themes.mp4` cycling; 28 × SFX `tick` |
| 68.5 | themes | C_Main 18 (accent word) | All **measured.** 4.5:1 | "All measured." | contrast chip |
| 71.5 | outro | C_Main 09 (stacked, accent) | **PUT IT ON**<br>**YOUR**<br>**CALENDAR** | "Put it on your calendar." | to black. SFX `hit` at 72.2 |
| 74.0 | outro | C_Main 20 (slow fade) | kloq.dev | — | held chord, soft tail |

## Alternates

If the scene needs a second beat or a card reads too long:

- component: "Your repo. Your source." / "Not a dependency."
- physics: "Nothing lerps." / "Every drag has a spring."
- keys: "No mouse required." / "Nothing the host page owns."
- views: "Day. 3-day. Week. Month. Agenda. Year. Timeline."
- scale: "No virtualisation tricks. Just fast."
- command-k: "Type it. It's on the calendar."
- design-mode: "Every token, live." / "Figma-style. In the app."
- themes: "Dracula. Nord. Tokyo Night. Catppuccin…" (one per tick)
- outro: "Ship a calendar you actually like."

## Copy that shouldn't change

- Install line, verbatim: `npx shadcn@latest add @kloq/kloq`
- Numbers must match the captures: 19 themes, 7 views, ~50 bindings, 10,000
  events, 9 ms, 4.5:1. Re-check `src/markers/perf.json` after a re-capture.
