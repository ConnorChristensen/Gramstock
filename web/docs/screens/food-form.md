# The food form

**Status: Settled** as a whole: the user iterated on this screen and on its [family tree](food-tree.md) until it worked. Parts not built yet are **Proposed** and marked. Part of the [web docs](../README.md).

**Serves:** B1, B3, B4, B9, B9a, B15, B16, B17, B18, C1, C2, C5, D3, L10. **Addresses:** `/foods/new` (create), `/foods/new?barcode=<code>` (create from an unknown scan), `/foods/<id>` (edit). **Module:** catalog (`modules/catalog/ui`), writing stock's settings through stock's contract when stock is installed.

## Who uses it, and when
The [organiser], at a desk while building the food list, or at the kitchen counter when a scan finds a barcode the household doesn't know (journey 2), with the package in their other hand. The second case sets the pace: it must be quick for a product that only needs a name, a size and a date meaning, and complete for one that needs more.

## Layout, top to bottom
1. **Title** ("New food" or "Edit food") and "* Required".
2. **Notices**, only when they apply: what Open Food Facts filled in, or that it knew nothing or couldn't be reached ([below](#a-new-food-from-an-unknown-barcode)); "someone changed this food since you opened it" with Reload (J8); "some boxes need another look"; a failed save, with "the food itself is saved" when only a later write failed.
3. **The family tree** ([food-tree.md](food-tree.md)): the categories above, joined by lines to
4. **the food's own card** in the middle, holding the form:
   - **Kind** (new food only): Product ("something you buy: a brand and size, or a loose food such as bananas") or Category ("a collection you name, such as Pasta or Dark chocolate").
   - **Name** \*, focused on open. A new name is checked against existing foods after a pause in typing (B15); matches are listed as links with "This food is different" to tick before saving.
   - **Measured in**: grams or millilitres. Fixed once saved, shown as text on an edit (B14 not built).
   - *Product only:* **Loose** ("no brand or fixed package, I say how much each time"); for a packaged product, **Brand** and **Package size** \*; **Barcodes**, each a row with the code, packages per scan (not for a loose product) and a remove button, then "Add a barcode".
   - *With stock installed:* **Dates**: what the date on the package means (best before, use by, never expires, or "same as its category"), always visible because no package can be added without one; folded under it, **"Shelf life in days, months or years"**: sealed, after opening, frozen, after thawing, each with the [duration control](../patterns.md#durations), and "usually kept frozen".
   - *With stock installed:* folded **"Rarely needed"**: "Never kept in stock (tap water, ice)".
5. **the foods inside** the food, as more cards below, joined by lines.
6. **Delete food** (edit only), with one confirmation in place that says what stays (B18). A deleted food opens with a notice instead of the form.
7. **Save**, floating at the bottom end: "Save food" or "Save changes".

After saving: a line naming what was saved, and "Add another food" (or "Keep editing").

## Behaviour
- **Nothing is sent until Save** ([principle 3](../principles.md#3-one-save-for-the-whole-screen)). Then the form writes, in order: the food, the foods made in cards, renames, the lines, the barcodes, stock's shelf life and "not stocked". Each write is repeat-safe, so a failed save is fixed by pressing Save again.
- **Problems show on the box or the card** once Save was pressed, with a summary at the top.
- **Switching to Product removes the cards inside** (a product holds nothing). Switching to Loose hides brand, size and packages per scan.
- **A packaged product needs a size** here, because stock refuses a package without one ([decision](../../../docs/decisions/foods.md#2026-12-21-the-food-form-lives-in-the-catalogs-ui-package-and-a-packaged-product-needs-a-size)).
- **Without stock installed,** Dates and Rarely needed are not there.

## A new food from an unknown barcode
1. The [scan screen](scan.md) says "Unknown barcode 4001234567890" with **"Add it as a food"**.
2. That opens `/foods/new?barcode=4001234567890`: the barcode is in the first barcode box and the host is asked what Open Food Facts knows, once per barcode on this screen. Under `next dev` a dialog asks before each lookup, so development doesn't spend the source's rate limit.
3. The form opens whatever the answer, so a slow or missing source never stops the household adding the food by hand. Name, brand, size and measure are filled in as ordinary boxes, with a note: "Filled in from Open Food Facts. Check the name, brand and size before saving: people type that data in, and it can be wrong." A name in another language than the household's says which language (L10).

### Proposed: the rest of D3
Not built; to be agreed before building.
- **"I already have this food"** at the top of a form opened from a barcode: a [food picker](../patterns.md#choosing-a-food) (products only). Choosing one opens that food's form with the barcode added as a new row, ready to save. This is how a new pack design of a known product gets its barcode.
- **Suggested categories** from Open Food Facts' category codes, as a row of chips above the tree ("Suggested: Yogurts, Dairies"). A tap adds a category card above the food: the household's category with that name if one exists, otherwise a new one (B16: created with one tap). Chips already used disappear.
- **Back to the scan.** When the form was opened from the scan screen, saving returns there with the entry for this barcode open, so the printed date is typed next and unpacking carries on (journey 2). The "Add another food" choice is not shown in that case.
- **Shelf lives inherited** from the chosen categories are shown as the folded boxes' placeholders ("same as Yogurts: 21 days"), once C3 and B6 are on screen.

## Proposed: the fields not built yet
In the order they would sit on the card. Each is folded unless the person needs it at creation.
- **Nutrition per 100 g / 100 ml** (B3), after Barcodes, for a product: kcal, protein, carbohydrate, fat, fibre, sugars, saturated fat, salt, as a compact two-column grid, pre-filled from the source with the source named. A category instead shows its **range** read-only (B5, "510–600 kcal from 3 in stock"), with the products behind it listed. Open question 2 asks when this section is shown.
- **Portions and density** (B7, B8), folded: each pre-filled value with its source and an edit box; "Add a portion" for one no database has.
- **Keep stocked** (B9), under Dates: off, or "at least [amount]" or "at least [n] sealed packages".
- **Food group** (I3), with the settings that flow down (B6), folded with the shelf lives as "Settings that flow down". Where two categories at the same distance disagree, the box says so and asks which wins.

## Why it works
- **Everything on one screen,** so nothing is found missing at the cupboard: the Grocy pain point of units and barcodes only after saving, and parents that took long to make with no clear purpose ([inspiration](../inspiration.md#grocy)).
- **Common boxes open, rare ones folded:** a quick product needs kind, name, measure, size and date meaning, all visible; shelf lives and "not stocked" are a tap away, never on another screen.
- **The food sits in its family** ([food-tree.md](food-tree.md)), so categories are part of making the food, not a later chore.
- **One Save,** so the person doesn't have to know which part goes to which module.

## Gaps between this doc and the code
- "Back to stock" in the header and after saving repeats the navigation ([principle 1](../principles.md#1-one-place-for-each-job)).
- Everything under "Proposed" above.

## Open questions
1. **Three parts of this screen are still marked "proposed by the agent, not yet confirmed" in the decisions log:** shelf lives typed in months or years and saved as days, deleting a food from its screen, and the form living in the catalog's UI package with a required package size. Confirm them, or say what to change.
2. **When is the nutrition section shown?** The food list is shared, but nutrition is per person ([principle 13](../principles.md#13-nutrition-stays-out-of-sight-until-its-on)). Options: shown to anyone whose nutrition is on; shown folded to everyone once anyone in the household has nutrition on; always shown.
3. **After saving from a scan, back to the scan?** (above).

[organiser]: ../../../docs/personas/generic/organiser.md
