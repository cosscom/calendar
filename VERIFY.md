# kloq — manual verification

Everything here is **reasoned-correct and unit-tested but never actually
exercised**. The suite is 2800+ tests in a Node environment: no DOM, no
gestures, no animation, no screen reader, no clipboard, no touch. Every item
below is something a test genuinely cannot answer.

Ordered by risk — the things most likely to be broken, and most costly if they
are, come first.

Run `npm run dev`.

---

## 1. Recurrence — the highest-risk area

> **Automated** in `e2e/recurrence.spec.ts` (5 tests): the block staying put
> while the dialog is open, dismissal writing nothing, all three scopes
> conserving occurrences, and right-click Delete asking. Re-check by hand only
> if you change that flow.

This flow has produced **six bugs**, five of them silent and one that destroyed
data. It has never once been driven in a browser.

The seeds give you a weekly standup (Mon–Fri) and a fortnightly 1:1.

- [ ] Drag the **third** standup back past the **first**. The series shifts
      wholesale and still has the same number of occurrences. *(The original
      bug annihilated every earlier one, while keeping `COUNT` at 4 — which is
      exactly why nobody saw it.)*
- [ ] While the scope dialog is open, the block **stays where you dropped it**
      rather than snapping back. This is the entire point of the deferred
      commit.
- [ ] Choose **This event** → one occurrence detaches, the rest keep repeating.
- [ ] Choose **This and following** → the series splits in two.
- [ ] Choose **All events** → the whole series moves by the drag delta.
- [ ] **Dismiss** the dialog → the block springs home and *nothing* is written
      to the store.
- [ ] Repeat for **resize**, **all-day lane drag**, and **⌥-arrow nudge** —
      all four go through the same path.
- [ ] Right-click a recurring event → **Delete** asks the same question.
      "This event" removes exactly one.
- [ ] Select one and press **⌫** — also asks.
- [ ] **⌘C** and **⌘D** on a recurring instance copy *that occurrence*, not the
      series. Paste should not produce something that repeats forever.

## 2. Drag constraints

Pass `minDate`, `maxDate` or `isSlotDisabled` to see hatched regions.

- [ ] Drag a block down through a hatched band — it **stalls at the edge** and
      jumps to the far side once the pointer clears it, with no snap-back
      stutter. Refusal is a clamp, not a validation.
- [ ] **Grow** a resize into a band → stops. Then **shrink** an event that
      already straddles one → must work. *(This is the anti-trap rule: judging
      the resulting body instead of the swept delta would freeze it.)*
- [ ] Hold **⌥ on the final frame** of a move over a slot that's legal to move
      into but not to copy into → the carried block springs home.
- [ ] The hatch reads as refused with colour vision removed, and in
      `forced-colors` mode.

## 3. Touch — needs a real device, not devtools emulation

- [ ] **Scroll the time grid with a finger.** It was completely unscrollable
      before (`touch-action: none`); this is the highest-value check here.
- [ ] **Long-press empty grid** creates an event. The outline fills over the
      hold and reads as "keep holding".
- [ ] Long-press does **not** also open the context menu. *(The engine claims
      that gesture; the trade-off is that the grid menu is unreachable by
      long-press on touch — confirm that's acceptable.)*
- [ ] Long-press on an **event** still opens its menu.
- [ ] A slow ~6px finger drag doesn't arm a move *and* open a menu.
- [ ] `preventDefault()` on `touchmove` after a long press arms — **iOS Safari
      is the risk**; if it fails, the grid scrolls out from under the create.
- [ ] Resize handles and chips are comfortably hittable (24px+).

## 4. Responsive / forced day view

- [ ] Narrow the window below 640px → collapses to day view.
- [ ] Widen again → returns to the view you had.
- [ ] Pick Agenda *while* narrow, then widen → it does **not** yank you back.
- [ ] Multi-column presets are disabled with a "Too narrow for week" tooltip.
- [ ] Put `<Kloq>` in a ~380px sidebar on a wide monitor → also collapses.
      *(It measures its own box, not the viewport.)*

## 5. Screen reader — VoiceOver / NVDA / JAWS

- [ ] A day column announces as a list with its real date and event count.
- [ ] Tab reaches **one** event, arrows walk the rest (roving tabindex).
- [ ] A drag announces **once on drop** — "Design review moved to Tuesday,
      10:00 AM – 11:30 AM" — and nothing during.
- [ ] A rejected commit announces **assertively**.
- [ ] Focus lands somewhere sensible after delete, undo, view switch and panel
      close — never on `<body>`.
- [ ] The event panel announces "Event details open, press Tab to edit" rather
      than stealing focus. *(Deliberate: it opens on every arrow press, so
      grabbing focus would ping-pong. Worth judging whether it reads right.)*
- [ ] Escape arbitration: with ⌘K open over the panel, one Escape closes the
      menu and leaves the panel. Then Escape inside the recurrence builder and
      the reminder field.

## 6. Clipboard — cross-browser

- [ ] **⌘C** a selection, paste into an email → sensible plain text.
- [ ] Copy a real `.ics` snippet from elsewhere, **⌘V** into the calendar.
- [ ] Chrome rejects non-allow-listed `text/calendar`; confirm the plain-text
      retry path works.
- [ ] Firefox has no `clipboard.read()` — confirm the internal-buffer fallback.
- [ ] Deny clipboard permission → still degrades to the buffer.
- [ ] A 3-event paste is **one** ⌘Z.

## 7. Marquee and multi-select

- [ ] **⌘-drag** on empty grid draws a marquee; ⇧ adds to the selection.
- [ ] Nothing appears before the 4px threshold.
- [ ] Edge auto-scroll while dragging past the viewport.
- [ ] Escape cancels back to the previous selection.
- [ ] Reduced motion → no entrance fade.

## 8. Views

- [ ] **Year view** (`y`): tiles stagger in; the density ramp is legible but
      doesn't outshout the today badge — check **Solarized light** and **Nord
      dark** specifically; clicking a day opens day view, a month heading opens
      month view; sane column count at 700 / 1100 / 1600px.
- [ ] Year keyboard: Tab reaches exactly one day (today), arrows cross month
      boundaries, `Home`/`End`/`PageUp`/`PageDown` behave, and arrows with
      focus *outside* the grid still step the year.
- [ ] **Month** `+N more` opens and the list matches the count. *(The list is
      now built on open rather than on render — that was 340ms at 50k events.)*
- [ ] **All-day lane** `+N more` is reachable by mouse **and** keyboard.

## 9. Time zones

- [ ] `displayTimeZone="Asia/Tokyo"` → the axis, headers, now-line **and the
      blocks** all move together.
- [ ] Drag across midnight in that zone.
- [ ] Drag across a DST boundary — a 1h meeting stays 1h.
- [ ] `timeZones={["America/Los_Angeles","Asia/Kolkata"]}` → gutter columns
      line up with the hour rules and Kolkata shows `:30`.

## 10. Themes and contrast

- [ ] Event text across all 14 themes × light/dark. Measured at ≥4.5:1, but
      dark mode reads slightly paler than before — check **Dracula** and
      **Nord** dark.
- [ ] `busy: false` events read as free (hatched, not filled).
- [ ] Multi-selection ring is visible in every theme.

## 11. Async / optimistic revert

Design mode (`⌥D`) → Network → **Async server** on, failure 25%.

- [ ] Drag events until one fails → springs back with a shake and a toast.
- [ ] With `prefers-reduced-motion: reduce`, the failure is still
      *communicated* — this is the one path where reduced motion removed the
      only signal, so it now announces assertively.

---

## Known-unfinished

- **Cross-midnight events are clamped, not split** — an 11pm–1am event draws
  as ending at 24:00. The stored event, recurrence and ICS export are correct.
- **Publish is gated** on an explicit decision.
