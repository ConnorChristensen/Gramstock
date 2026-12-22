# Today

**Status: Proposed.** Part of the [web docs](../README.md).

**Serves:** H1, H2, H3, F6, F8, D14, D11, E8. **Address:** `/today`, the home screen once the planner exists ([navigation](../navigation.md)). **Module:** planner, with stock and nutrition sections when installed.

## Who uses it, and when
Everyone, several times a day: a [member] checking what's for dinner and how much is theirs, the [organiser] seeing what needs using up, a [nutrition tracker] seeing today's totals. It answers "what now?" in one look, so it shows **today only** and links out for everything else.

## Layout, top to bottom
1. **Today's meals,** one card per meal slot that has entries, in slot order ("Lunch", "Dinner"):
   - the dish and **each eater's portion** ("Alex 450 g · Sam 300 g · Robin 250 g"), the person looking at it first;
   - **Cooked** as the card's button (F8), which opens the cook confirmation ([recipes.md](recipes.md#cooking)); a cooked meal shows "Cooked" and Undo while F8a allows it;
   - "From Monday's batch" for a meal planned from leftovers (F5).
   An empty day says "Nothing planned today" with **Plan today**.
2. **Your day so far** (nutrition on only): kcal and protein, carbs and fat against your targets, as bars, a range where a meal has a generic ingredient ("1,820–1,950 of 2,000 kcal"), "at least" where a value is unknown, and the [accuracy note](plan.md#totals-and-flags) one tap away.
3. **Needs attention** (H2), a short list, worst first, each line a link:
   - expired and overdue packages ("Chicken breast: expired yesterday"), then expiring soon, then opened ones to use up;
   - "check stock" flags (D11);
   - "**3 recipes you can cook now**" (E8), linking to the recipe list filtered.
   It shows at most five lines with "See all in stock" (the stock view with its filter on), because a long list here is one nobody reads. Nothing to show: the section is left out, not an empty box.
4. **Scan,** a floating button, opening the [scan screen](scan.md) in Scan in (H3). On a phone the navigation's middle Scan button is the same thing, so the floating one is for wide screens only.

## Why
- **Today only.** The week is the plan's job, the full expiry list is the stock view's ([principle 1](../principles.md#1-one-place-for-each-job)); Today links to both.
- **Portions first,** because "how much is mine" is the question at the table (F3).
- **Attention capped at five,** so the screen stays calm (product principle "small and calm").

## Open questions
1. **A household without the planner** (pantry only): is Today just "needs attention" and Scan, or is the stock view the home screen? See [navigation](../navigation.md#open-questions).
2. **Tomorrow's meals** at the bottom ("Tomorrow: chili, take it out of the freezer")? Useful for thawing, but it starts to repeat the plan.

[organiser]: ../../../docs/personas/generic/organiser.md
[member]: ../../../docs/personas/generic/member.md
[nutrition tracker]: ../../../docs/personas/generic/nutrition-tracker.md
