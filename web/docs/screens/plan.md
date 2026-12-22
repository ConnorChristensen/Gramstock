# The week planner

**Status: Proposed.** Part of the [web docs](../README.md). Tandoor's meal plan layout was not checked for this draft ([inspiration](../inspiration.md#tandoor)).

**Serves:** F1, F2, F3, F4, F5, F6, F6a, F7, F8, F9, F10, F10a, F11, G2, L4. **Address:** `/plan` (this week), `/plan?week=2027-W03`. **Module:** planner, with nutrition and stock when installed.

## Who uses it, and when
The [organiser], on Sunday (journey 3), planning the week in minutes and then making the shopping list. Members look at it to see the week; [nutrition trackers][nutrition tracker] look at their totals.

## Layout
### Wide screen
The main layout ([principle 4](../principles.md#4-desktop-first-still-works-on-a-phone)).
- **The seven days as columns and the meal slots as rows,** so the week is seen at once, the week starting on the household's day (L4), with **‹ ›** for the previous and next week. Today is marked.
- **An entry** shows the dish, who eats and their grams ("Alex 450 g · Sam 300 g"), and "from Monday's batch" for leftovers. With stock, a mark when stock doesn't cover it (F9).
- **+ in each slot** adds an entry.
- **Under each day,** a row with each nutrition-on person's day totals and flags ([below](#totals-and-flags)).
- **"Add missing to shopping"** as the floating button (G2), for the whole week.

### Phone
- **The week's days as a row of chips** at the top (Mon 13 … Sun 19) with **‹ ›**. A day with a flag shows a dot.
- **One day at a time** below: its meal slots in order, each a card with its entries, and the day's totals at the bottom. Swiping sideways moves to the next day. One day at a time because seven columns don't fit 360 px.

## Adding an entry
A sheet over the plan:
1. **What:** a [food picker](../patterns.md#choosing-a-food) offering recipes, products and categories, or **leftovers** of a batch planned earlier in the week (F5).
2. **Who eats:** the household's members as toggles, everyone by default (F2).
3. **How much:** each person's grams. For nutrition-on members, "auto" balances them toward their targets (F3); typing a number locks it, shown by a lock that unlocks it. A member without nutrition gets their default portion. For a recipe, an extra **"for later: [750] g"** plans leftovers into the batch (F4).
4. **Add.** The batch to cook ("1.5 kg batch") is shown on the entry.

A day that can't be balanced says on the day which meal is the reason ("Chili: kcal unknown, no value for Brand X pesto") and leaves the portions as they are (F3).

## Totals and flags
Per nutrition-on person, under the day:
- **kcal, protein, carbs, fat** against targets, as bars with the number ("1,820–1,950 / 2,000 kcal"); a range that straddles the target says "could be over" and names the generic ingredients behind it (F6a); unknown parts say "at least" with what is missing (F6).
- **Flags** from the guideline (F7): "low fibre", "salt over", or "not checked: pesto has no fibre value". A tap shows the meals behind it.
- **How exact is this?** (F11), a fold listing what the numbers rest on: weighed or eyeballed plates, estimated finished weights, generic ingredients, assumed densities, ingredients left out.
- **The week**, a fold under the last day: averages against targets.

Each person's figures are visible to the household (A4), each under their own name.

## Past weeks
‹ goes back into history (F10): the same layout, read-only except for corrections (F10a: who ate, how much, adding or removing an entry). A past day says "saved as it was on 13 Jan" so nobody expects it to follow later recipe edits.

## Why
- **Week at a time on a desk,** day at a time on a phone: the organiser plans the week at a desk, and anyone checking a day on a phone needs only that day.
- **Portions in the add sheet,** not a later step: a meal without portions is half planned ([principle 2](../principles.md#2-nothing-behind-a-hidden-step)).
- **Totals on the day** they belong to, so swapping a side on a low-fibre Tuesday (journey 3) happens where the flag is.

## Open questions
1. **Moving an entry** to another day or slot: drag on a wide screen, and "Move to…" in the entry's menu on a phone?
2. **Nutrition-off members' view:** do they see the others' totals (A4 says visible by default), or only on request?

[organiser]: ../../../docs/personas/generic/organiser.md
[nutrition tracker]: ../../../docs/personas/generic/nutrition-tracker.md
