# kloq

A calendar obsessed with micro-perfection. Built on [coss ui](https://coss.com/ui).

> Two ways in: `npm install @kloq/kloq` (the compiled build) or the kloq
> shadcn registry (`npx shadcn add https://www.kloq.dev/r/kloq.json`), which lands
> the library in your repo as MIT-licensed source you can edit — all of it, or one
> piece at a time (`…/r/core.json`, `…/r/month-view.json`, `…/r/event-panel.json`),
> or picked from a list with `npx @kloq/kloq init`. [`packages/kloq`](packages/kloq) is that
> source's home; this repo root is the docs site, live demo, and registry
> server.

Every interaction is hand-tuned: drag-to-create with visible snap magnetism, a
pointer weld that never drifts, ramped edge auto-scroll, springs sampled into
real easing curves — and a Figma-style **design mode** (`⌥D`) that annotates the
craft live while you use it.

## The interactions

- **Drag-to-create** — 4px intent threshold, 15-minute snapping (`⌥` for 5),
  eased magnetism instead of teleporting, clean inversion when you drag upward
- **Drag-to-move** — the grabbed point stays welded under the pointer, origin
  ghost at 40%, Escape springs it home, cross-day snapping with live labels
- **Resize** — 8px hit zones straddling the block edge (bigger than the pixels
  you see), cursor hints before the grip appears
- **All-day lane** — drag horizontally to span days; drag a timed draft across
  a column boundary and it *promotes* into the lane mid-gesture
- **Event panel** — anchored beside the block, grows out of the event, follows
  it per-frame while you drag, `⌘↵` to save
- **Design mode** (`⌥D`) — annotation pins explaining the details, live
  computed-style inspect (size / radius / padding / type / gap), a craft-bus
  inspector streaming drag velocity, theme picker

## Engine rules

The drag engine lives by a few laws (`packages/kloq/src/calendar/use-drag-engine.ts`):

- `pointerdown` + `setPointerCapture`, one state machine, one rAF loop
- transforms are written straight to DOM nodes — React sees **nothing** until drop
- every frame publishes to a zero-render pub/sub (`craft-bus`) that the
  design-mode inspector reads
- settle/cancel springs run through WAAPI with a damped spring sampled into a
  CSS `linear()` easing, so they can be inspected
- `prefers-reduced-motion` gets designed alternatives, not `animation: none`

## Run it

```bash
npm install
npm run dev   # → http://localhost:3000
```

## Roadmap

Shipped: npm packaging with controlled/uncontrolled events + persistence
adapters and an optimistic-commit seam, swappable component slots (typed
contracts, coss defaults), view config (`week` / `workweek` / `day` / n-day) with animated
switching, themes, and a resource timeline (`view="timeline"`) — rooms,
staff or machines as lanes, drag to book, drag across rows to reassign.
The `⌘K` command menu, keyboard navigation, and undo/redo are shipped too.
