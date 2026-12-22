# The family tree on the food form

**Status: Settled** (decided by the user, [decision](../../../docs/decisions/foods.md#2026-12-22-categories-are-shown-as-cards-in-a-family-tree-on-the-food-form)). Part of the [web docs](../README.md); it sits inside the [food form](food-form.md).

**Serves:** B1, B2, B6, B10, B16, B17. **Code:** `modules/catalog/ui/src/food-tree.tsx` (cards and lines), `food-graph.ts` (the state, as pure functions), `food-save.ts` (what a save writes).

## What it shows
The food being made or edited is **a wide card in the middle**. The **categories it belongs to are cards above it**, and **the foods inside it (for a category) are cards below it**, each joined to the card it hangs from by a line, like a family tree. Cards side by side share a horizontal bar, so several parents or several members read as one row.

```
        [Chocolate]      [Baking]
              \            /
            [Dark chocolate]          <- the food being edited
              /            \
   [Brand X 70% 100 g]  [Brand Y 85% 100 g]
```

## How it grows
- **A round plus sits on the edge of a card**, half over it, in the middle: on its top edge to **add a category above**, on its bottom edge to **add a food inside**.
- **The middle card has both pluses.** Cards above have only the top plus, so they grow upward (a category of a category, to any depth). Cards below have only the bottom plus, so they grow downward. Every card is on screen and the tree never folds back on itself.
- **A product's bottom plus is greyed out,** and hovering it says "A product can't contain other foods. Only a category can." The plus is there, so the rule is visible rather than missing.
- **A plus adds an empty card** with a search box focused: "Choose a category" above, "Choose a food, or name a new one" below, with one line on what a category does (B16). It offers existing foods not already on screen (categories only above; products and categories below) and, for a name that matches nothing, **"Create the category ‘…’"** (or product). A name that already exists is picked, not made again.
- **An existing food's card** shows its kind, its name in an editable box (a rename is saved with the form), "Open" to go to its own page, and × to take it off. Opening a card above loads that category's own parents, so the tree above grows as far as it goes.
- **A new food's card** is marked **New**: a category needs only its name; a product also needs its measure and package size. Its other details are filled in by opening it after saving.
- **× on a card takes out the line** to the card it hangs from, and every card that only that line held up. It removes the membership, never the food.

## What Save does with it
- **Only the lines the form read are compared.** A category's other members, or a member's other categories, that were never on screen are never touched. A save writes the new foods, the renames, the new lines and the removed lines, nothing else.
- **An empty card is refused** on Save, with "Choose a food here, or remove this card." on it.
- **A loop is refused** by the catalog (`membership_loop`, "A category cannot end up inside itself") and shown at the top.
- Switching the middle food to a product removes the cards inside it before saving.

## Why a drawn tree
- **The relationship is the point of the food list.** Products are exact, categories are ranges, settings flow down (B1, B5, B6). A drawing shows *what is inside what* at a glance; the list of category chips it replaced showed only names.
- **It answers Grocy's pain points directly.** Grocy has one parent field, one level up, and making a parent was slow with no clear sense of what it was for ([comparisons/grocy.md](../../../docs/comparisons/grocy.md)). Here a category is made in place with one line on its purpose, several parents sit side by side, and the chain goes up as far as the household likes.
- **Growing only outward keeps every card reachable.** If cards above could also grow downward, a category's other members would mix with the food's own family and the tree would become a graph that doesn't fit a screen.
- **Making the food and placing it is one act.** The person doesn't save a product and then go to a category to add it; categories are part of creating the food (B16, B17).
- **A plus that is greyed out teaches the rule** that only categories hold things, without a paragraph of help.

## What was rejected
- **A list of category chips with a picker** (the first version): the relationship was hidden behind names, and nothing could be done to a category from there.
- **Pickers only, with no editing of a category on the food's form**: renaming or nesting a category meant leaving the food half made.
- **The whole food form inside every new card**: too heavy; a new card asks only what's needed to exist, and the rest is done by opening it.

## What it gives up
- **Width.** Cards side by side need horizontal scrolling on a phone. The middle card is as wide as the screen allows (36 rem at most), the others 18 rem.
- **A new food made in a card has only a name** (and a product's measure and size) until it is opened.
- **Partial view.** The tree loads the food's own parents and members and the parents of the cards above. It does not show the other members of the categories above, nor load the existing members or other categories of a card below (only cards added on this screen appear under it). The [browse screen](foods.md) is for seeing a whole category.

## Gaps between this doc and the code
None known.

## Open questions
1. **On a phone with three or more parents,** is horizontal scrolling acceptable, or should a row of more than two cards wrap? Not tried on a real phone yet.
2. **Ranges and stock on the cards** (B5, D4): should a category card show "510–600 kcal, 3 in stock" once nutrition exists? It would show why the category matters without opening it, at the cost of busier cards.
