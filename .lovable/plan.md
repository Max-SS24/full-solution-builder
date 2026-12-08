# Results inside the chat, with side tabs

## What the user will see

```text
Desktop / tablet (wide)
+-----------+------------------------------------------+
| TABS      |  Navigator chat (scrolls)                |
| Care      |  You: I need PTSD help near Decatur      |
| options 6 |  Navigator: Here are 6 care options...   |
| Next      |   [card] [card] [card] (inside chat)     |
| steps     |  You: (tapped "Next steps")              |
| Care Card |  Navigator: Your next steps...           |
| & prep    |   [step list inside chat]                |
|           |------------------------------------------|
| [What am  |  [ type a message...          ] [Send]   |
|  I seeing]|                                          |
+-----------+------------------------------------------+

Phone
+--------------------------------+
| [Care options][Steps][Card] -> |  sticky strip at top of chat
| chat messages + result cards   |
| ...                            |
| [What am I seeing?]            |
| [ type a message ] [Send]      |  stays above the keyboard
+--------------------------------+
```

1. Results appear as a message in the chat. The care option cards (with VA/Community/Telehealth filters and Compact/Detailed) sit inside that chat message, so the conversation and results scroll together. The separate results area below the chat goes away.
2. Side tabs (left on wider screens, a scrollable strip on top for phones): Care options, Next steps, Care Card & prep. Tapping a tab posts that section into the chat as a new Navigator message (e.g. "Here are your next steps" with the steps), and scrolls to it. Tapping the same tab again jumps to the existing message instead of duplicating it, unless results changed.
3. The active tab follows what's on screen: scrolling the chat to a section's message highlights its tab.
4. The "What is this?" button becomes "What am I looking at?" and its answer names the exact thing shown and explains it in more detail, for example:
   - A selected clinic: name, VA or community, distance and how it was estimated, phone, payment info, whether the listing names the person's need, what the source check does and does not confirm, and a suggested next action (call and ask about referrals).
   - Care options list: how many, how they're sorted, what the filters and badges mean, what "verified" and "needs review" mean.
   - A next step: what the step is, why it matters for their stage, and its official VA link.
   - Care Card / prep: what's on the card, that it's rechecked before printing, and how to download it.
   - When several things are visible, it says what it sees and asks which one they mean.
   Explanations come from fixed app text and the listing's own data, never invented.
5. Phone keyboard and browser address bar: the chat fills the visible screen height, the message box stays just above the on-screen keyboard, the newest message stays visible while typing, and the top tab strip never hides under the browser's address bar as it shows or hides.

## Unchanged
Crisis/911 handling, "show results now?" consent, guest limits, different-options rules, Care Card rechecks, accessibility (keyboard tabs, announcements, focus), and the saved backup of the old layout.

## Technical details
- `src/routes/index.tsx`: messages gain an optional `section` field (`options | steps | card`) rendering the existing panels inline in the transcript; remove the standalone results block and the hidden-on-mobile chat column; single chat column with a `ResultsTabs` rail (vertical `lg:`, horizontal sticky strip below). Tab click appends a section message (or scrolls to the latest one for that section if its data key is unchanged). IntersectionObserver on section messages updates the active tab and `screen` context.
- `src/components/ResultsTabs.tsx`: support `orientation` (vertical/horizontal) with correct ARIA tablist arrow-key behaviour; tabs control the chat instead of panels.
- `src/lib/screen-context.ts`: `describeScreen` returns a fuller, structured explanation per focus type, using provider fields already held (kind, distance label, phone, payment, need match, verification status) and the step/guide text; ambiguity prompt lists visible items. Button label "What am I looking at?"; the user message records what was asked about.
- Mobile viewport: chat container `h-[100dvh]` with flex column; composer `sticky bottom-0` with `env(safe-area-inset-bottom)`; a small hook using `window.visualViewport` (resize/scroll) sets a CSS var for keyboard offset and keeps the last message scrolled into view on input focus; `interactive-widget=resizes-content` in the viewport meta.
- Tests: update existing route/results tests for inline results, add tests for tab-to-chat posting/no duplication, describeScreen detail per focus type and ambiguity, and live checks at 360/411px with focused input and at desktop width.
