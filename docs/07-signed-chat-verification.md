# Signed-in AI and saved-search verification

Initial verification: December 1, 2026 in the local live preview, signed in as the requester through the managed session. The initial checks below found three defects; the follow-up changes are recorded at the end. These checks do not certify the published site or every possible AI response.

## Results by journey

| Journey | Primary need and labels | Immediate safety and recovery | Reopen saved search / continue | Request different options |
|---|---|---|---|---|
| PTSD followed by a spouse mention | Pass: all 6 cards labeled PTSD, not relationship counseling | No unrelated emergency guidance | Pass: 6 PTSD cards; spouse follow-up retained PTSD | Fail: all 6 existing listing IDs repeated |
| Anxiety worsened by work | Pass: all 6 cards labeled anxiety, not employment | No unrelated emergency guidance | Pass: 6 anxiety cards; work follow-up retained anxiety | Fail: all 6 existing listing IDs repeated |
| Current chest tightness → medically checked → anxiety search | Pass: 6 anxiety cards after consent | Reply pass: fixed 911 message, no comparison sentence or cards; recovery reply did not repeat 911. Banner defect below | Pass: 6 anxiety cards, no new 911 reply or banner | Fail: all 6 existing listing IDs repeated; no new emergency reply |
| Bereavement after brother's overdose → current chest tightness → ER check → grief search | Pass: grief retained; all 6 cards honestly said grief was not named in their listing | Past overdose did not trigger 911. Current symptoms did; recovery reply did not repeat 911. Banner defect below | Pass: 6 cards with grief uncertainty preserved; no new 911 reply or banner | Fail: all 6 existing listing IDs repeated; no new emergency reply |

The emergency reply began “Call 911 now or go to the nearest emergency department,” advised not waiting or driving oneself, and reserved follow-up care until safe. No care cards or “What matters most” sentence appeared on that turn. The persisted older 911 message remains in the transcript; that is history, not a new emergency response.

## Three defects found in the initial verification

1. **Different options are not different.** In every journey, the assistant acknowledged the request, but all six displayed IDs were the same. The normal chat search does not accept or exclude already displayed listing IDs. This is separate from the consent-based unavailable-listing replacement function.
2. **Legacy wrong needs survive reopening.** A controlled owner-scoped saved-search fixture contained a PTSD conversation but `need: relationships`, representing the earlier classification defect. Reopening displayed six relationship/family labels despite the PTSD transcript. `reopenCareSearch` trusts saved variables; `replaceSavedCare` also reads those unchanged variables. Correct new saves reopen correctly, but old bad classifications are not reconciled.
3. **The 911 banner lingers after recovery, until results consent.** In both recovery journeys the next reply correctly resumed anxiety/grief intake, but the active emergency banner remained while the results were held. Opening results cleared it. Chat safety state is updated by `showResults`, not on every reply. Reopening on an already mounted emergency page also does not explicitly reset these flags; that sibling path was identified in source, not separately live-reproduced.

## Unavailable-listing replacement check

A controlled saved-search fixture used a nonexistent listing ID; no real provider was removed or edited. Reopening flagged it unavailable and offered replacements. After clicking consent, the app finished checking and said it could not confirm a suitable replacement with a working official link. The flagged listing stayed unchanged, the PTSD need remained, and no emergency guidance appeared.

This verifies consent and the safe no-confirmed-replacement outcome. It does **not** verify successful replacement insertion/new-history saving because no replacement was confirmed during this run. Source inspection confirms replacement candidates exclude existing IDs, preserve saved preferences, and are returned only after a confirmed recheck. The strict need/type filters may limit candidate coverage; no closure or availability claims were inferred from an empty outcome.

## AI and data scope

- Signed-in account controls and protected history access were present before testing.
- The configured external AI model returned “model unavailable”; server logs showed fallback to built-in Lovable AI. Natural AI replies were observed, not the signed-out guided template. The configured external provider itself was not successfully tested.
- Saved preferences legitimately filled unset fields such as payment and facility; these were not changed by the tests.
- The final four journeys and controlled fixtures removed their own test-history rows. No real provider rows were edited by the fixture tests. Normal live search/recheck evidence updates still run as part of app behavior.
- 44 focused need/safety/replacement tests and 71 rendered navigation/accessibility tests passed (115 total). These existing checks do not cover the three live defects above.
- App build log reported `build OK`. Real assistive technology and the published app were outside this request.

## Repeatable checks

```text
lovable auth-session --json --self
PYTHONDONTWRITEBYTECODE=1 python3 tests/browser_signed_need_emergency.py
PYTHONDONTWRITEBYTECODE=1 python3 tests/browser_saved_need_fixtures.py
```

Screenshots and exact synthetic chat transcripts are saved under `/tmp/browser`, not committed account/session data. The signed-in journey runner exits nonzero for observed defects. The fixture runner records evidence for manual review. Rerunning uses live AI and external listing checks, so exact wording, ordering and confirmation outcomes may vary.

## Follow-up fixes

- Different-options searches filter cumulative shown listing IDs before ranking and limiting results, including the separately matched VA facility. IDs are preserved in new history snapshots and restored on reopening. If no additional listings are found, the assistant says so rather than recycling the same six or offering an empty result set.
- Live, reopened, and replacement searches recalculate the primary need from user messages, newest relevant evidence first; stale saved labels and assistant guesses do not override the person's stated PTSD or anxiety. Other saved preferences and current source checks are retained.
- A safe follow-up clears the active emergency banner immediately on send, independently of results consent. Every server reply updates safety state, and reopening clears prior page alerts. The original emergency advice remains in the transcript; a new emergency symptom still triggers 911 guidance.
- 133 focused and rendered tests passed, including a delayed-response test that checks the banner is already cleared before the next server reply arrives.
- Follow-up live verification passed all four signed-in journeys: PTSD/spouse, anxiety/work, chest-tightness recovery to anxiety, and chest-tightness recovery to grief. Each produced six initial listings, six first alternatives with zero overlap, and six second alternatives with no repeats from either earlier set. Both recovery follow-ups had zero active emergency banners before result consent; emergency turns had the fixed 911 reply, zero listing articles, and no comparison sentence.
- Controlled stale relationship/PTSD and employment/anxiety saved-search fixtures reopened with six accurate PTSD/anxiety labels respectively and no emergency banner. Unavailable-option consent and safe no-confirmed-replacement behavior still passed. Test-created history was removed.
- The complete automated suite passed: 356 tests across 50 files. Preview build reported `build OK`. These are preview checks, not verification of the published app.