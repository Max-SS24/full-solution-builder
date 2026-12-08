# Small visible-screen ("keyboard open") layout

## Goal
On phones, when the keyboard and browser bar leave only 30–40% of the screen (about 220–320px of a ~740px phone), the person can still see the message box, what they're typing, and at least the last reply.

## What the person will see
- When the keyboard opens and the visible area is short, the chat switches to a compact mode:
  - The Veterans Crisis Line bar shrinks to a slim one-line strip (still tappable, still says "Crisis Line: dial 988, press 1").
  - The results section strip (Care options / Next steps / Care Card) tucks away while typing and comes back when the keyboard closes.
  - The page header scrolls away instead of staying on screen.
  - The message box stays pinned right above the keyboard, grows to at most 3 lines, then scrolls inside itself.
  - The newest reply stays visible just above the message box.
- Dialogs (e.g. the portal message draft) fit the visible area and scroll inside, with the Close and Copy buttons always reachable.
- Closing the keyboard restores the normal layout without jumping the scroll position.

## Test profiles (to add and keep)
Visible heights checked at 360 and 411px wide:
| Profile | Visible height |
|---|---|
| Full phone, no keyboard | 740 |
| Keyboard open, small URL bar | 400 |
| Your device (keyboard half + URL bar) | 300 |
| Worst case (large keyboard, suggestions bar) | 230 |
| Foldable / landscape phone with keyboard | 180 |

For each: message box visible and typeable, Send button visible, Crisis Line reachable, last reply at least partly visible, no sideways scrolling, dialog buttons reachable.

## Technical details
- `src/hooks/useVisualViewport.ts`: add a `data-compact` attribute on `<html>` when `visualViewport.height < 420` or `--kb > 120`; keep existing `--vvh/--vvt/--kb/--safety-h`. Throttle via requestAnimationFrame.
- Crisis bar component: compact variant under `[data-compact]` (single line, ~32px); `--safety-h` updates accordingly.
- `src/components/ResultsTabs.tsx`: hide the sticky strip on phones under `[data-compact]` while the composer is focused.
- `src/routes/index.tsx`: composer textarea `max-h` of 3 lines in compact mode; scroll newest message into view on focus/resize; dialog uses `--vvh` for both phone and sm sizes.
- Playwright script: emulate profiles by setting the viewport height (Chromium can't open a real keyboard), focus the composer, assert the items listed above with bounding boxes inside the viewport.
- Unit test for the compact threshold logic.
- Limitation: final confirmation still needs a check on your real phone.
