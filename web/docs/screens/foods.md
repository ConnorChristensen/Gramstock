# Browsing the food list

**Status: Built, not reviewed.** Part of the [web docs](../README.md).

**Serves:** B2, B10, B11 (proposed), B15. **Address:** `/foods`. **Module:** catalog. **Decision:** [lazy tree](../../../docs/decisions/foods.md#2026-12-22-browsing-the-food-list-is-a-lazy-tree-the-shells-navigation-reuses-screen-titles).

## Who uses it, and when
The [organiser], to tidy the food list: find a food, see what a category holds, spot duplicates and gaps. Members rarely come here; they meet foods through stock, scan and recipes.

## Layout
- **Title** "Foods" and **New food** (the screen's main action; proposed: as a floating button, like Save on the form).
- **The tree, from the top level:** foods that are in no category, one row each. A category row has a chevron that opens it to its members, indented with a line at the start edge; it opens one level at a time. Each row shows the name, its kind and "In Chocolate, Baking": every category it is directly in. A food in two categories appears under both.
- Choosing a row opens the [food form](food-form.md).
- Empty: "No foods yet" with what would appear here; an empty category says "Nothing inside this category yet".

## Proposed additions
Not built; to be agreed.
- **Search** at the top, as in the stock view: typing shows a flat list of matching foods (case and accents ignored), each with its categories, instead of the tree. Finding "cumin" in a tree of 300 foods by opening categories is too slow, and a flat result is also where near-duplicates ("Cumin", "Cumin ground") show up side by side (B15).
- **Filter: Products / Categories / Data gaps** (B11). "Data gaps" lists foods missing nutrition, package size, portions, food group or shelf life, with what is missing named on the row and the recipes affected counted.
- **Start the tree from any category** (B10's "from any category"): the category's own page, reached from its form's "Open" or a row, shows the tree with it at the top. Proposed: the tree on `/foods?from=<id>` rather than a second screen.
- **Stock on a row,** when stock is installed: "350 g in stock" in the row's second line, so the organiser sees which categories are in use.

## Why
- One level at a time keeps hundreds of foods quick on a phone, and the API answers one level per call.
- Showing every category a food is in, on its row, makes several parents visible without a graph.

## Gaps between this doc and the code
- No search, filters or data gaps.
- The empty state has no button to add the first food ([patterns](../patterns.md#empty-loading-and-failed)).

## Open questions
1. **Is the top level right?** It lists foods in no category, which after a while is mostly the household's top categories plus uncategorised products. Should uncategorised products be grouped under their own heading ("Not in a category") so the top level shows the household's structure?

[organiser]: ../../../docs/personas/generic/organiser.md
