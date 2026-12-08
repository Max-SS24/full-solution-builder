# Previous results layout (before the chat + tabs workspace)

Saved Dec 8, 2026 at commit `cd57b1d`, before the redesign.

- `index.v1.tsx.txt` — the home page with chat on top and all results stacked below.
- `CareResultCard.v1.tsx.txt` — the result card before the compact view.

To go back: `git restore --source=cd57b1d src/routes/index.tsx src/components/CareResultCard.tsx`
(then remove `src/components/ResultsTabs.tsx` and `src/lib/screen-context.ts` if unused).
