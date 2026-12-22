# The shopping list

**Status: Proposed.** Part of the [web docs](../README.md). Built on what Grocy's and Tandoor's lists do ([inspiration](../inspiration.md)).

**Serves:** G1, G2, G3, G4, G5, B9, J8. **Address:** `/shopping`. **Module:** shopping, with stock (put away) and planner (from the plan) when installed.

## Who uses it, and when
The [organiser] fills it from the plan and keep-stocked rules; anyone, often a [member], ticks it off in the shop with the phone in one hand and a basket in the other (journey 10), and puts it away at home.

## Layout
1. **The list**, one household list, live on every phone (G1). One row per entry, with a large tick box at the start edge:
   - the food and the amount, and the packages it comes to ("Test Milk 1 L · need 600 ml → 1 package");
   - a category entry stays generic ("Chocolate, any: 200 g"), with the household's usual products as small text (G2);
   - where it came from, as a small mark: from the plan, keep stocked, or added by hand;
   - free text entries are plain rows.
   Ticked entries move to a **Ticked** group at the bottom, so what's left stays on top. A tick by someone else shows within seconds (J8).
2. **Add** at the bottom, within thumb reach: one box that is a [food picker](../patterns.md#choosing-a-food) (products and categories, created in place) with an optional amount, or plain text when nothing is chosen (G4).
3. **Fill the list**, a menu at the top: **Add missing from the plan** (G2) for this week, and **Add keep-stocked shortfalls** (G3). Each shows what it will add, with ticks to leave things out, then Add. Adding twice doesn't double an entry; it updates the amount.
4. **Put away ticked entries** (G5), the floating button once something is ticked.

## Putting away
One screen listing the ticked entries that are products, each as the package it will become: product, number of packages, and the default date, editable as a [printed date](../patterns.md#printed-dates). A category or free-text entry asks which product it became (a picker, products in that category first), or can be skipped. **Put away** adds them all and clears them from the list. **Scan instead** goes to the scan screen for those who prefer to scan each package; scanned entries are ticked off the list (proposed).

## Why
- **Ticked entries sink, not vanish,** so a mistaken tick is easy to find and untick in the shop.
- **Put away in one step,** because doing it one product at a time (Grocy's "add this item to stock" opens a purchase form per item) is the slow part of coming home.
- **Generic entries stay generic,** so whoever shops picks the brand in the shop (G2, E1b).

## Open questions
1. **Clearing:** do ticked entries that weren't put away (free text, a category) clear themselves after a day, or wait for "Clear ticked"?
2. **Scanning in removes the matching entry** from the list without a tick? It fits journey 10 but is a rule G doesn't state yet.

[organiser]: ../../../docs/personas/generic/organiser.md
[member]: ../../../docs/personas/generic/member.md
