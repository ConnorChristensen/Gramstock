# What the screens take from Grocy and Tandoor

Part of the [web docs](README.md). The household moves from Grocy (stock) and Tandoor (recipes, plan, shopping) to Gramstock, so their screens are the starting point: both have made many choices for these same jobs. This file says what is borrowed, what is left, and why. The full comparisons and the user's pain points are in [docs/comparisons/grocy.md](../../docs/comparisons/grocy.md) and [tandoor.md](../../docs/comparisons/tandoor.md).

## Grocy
Facts below were read from Grocy's public demo (version 4.8.1, as text, not as rendered pages) and its README, checked 2026-12-22. Layout and colours were not seen.

| In Grocy | In Gramstock | Why |
|---|---|---|
| **Stock overview:** a table with one row per product, a search, and filters for location, product group and status (due soon, overdue, expired, below minimum, in stock) | **Kept:** the stock view is a dense table with search and status filters ([stock designs](README.md#the-designs)) | The author's stock overview works with 300+ products. Location and product group filters are gone because Gramstock has no locations (PRD section 7) and categories replace product groups |
| **Quick actions on every row:** consume 1, consume all, open 1 | **Changed:** actions are one tap down, in the details panel | Most actions are on one package, and Gramstock shows packages, not one amount; a row of buttons on 300 rows is noise on a phone ([decision](../../docs/decisions/stock.md#2026-12-21-the-stock-view-is-a-dense-table-with-a-row-per-food-details-open-in-a-side-panel-or-a-modal)) |
| **Separate Purchase, Consume, Transfer and Inventory pages,** each with a product picker and a scan mode toggle | **Merged** into one scan screen with three modes ([Scan design](<design/Desktop/Scan.png>)), plus Add packages on the stock view | One place per job ([principles](principles.md#1-one-place-for-each-job)). Purchase asks for store, price, location and label; Gramstock has none of those, so only the date is left to ask |
| **Consume by scan** in one step | **Kept:** scan out takes the next package with no confirmation | It is the frequent action that keeps stock honest (D8) |
| **Product form:** about 40 fields on one page, then "Save & continue to add quantity unit conversions & barcodes"; barcodes and conversions are tables that only work once the product exists | **Rejected:** one screen sets everything, including barcodes, before the first save ([food form design](<design/Recipes, foods and lists/Food form, product from an unknown barcode.png>)) | The user's pain point: it wasn't clear that units could only be added after saving. Gramstock has one measure per food, so there is no unit table at all |
| **Parent product:** one field, one level | **Rejected:** a drawn family tree with several parents at any depth ([decision](../../docs/decisions/foods.md#2026-12-22-categories-are-shown-as-cards-in-a-family-tree-on-the-food-form)) | Pain points: one parent only, and making one was slow with no clear purpose |
| **Default due days of 0** for every product | **Rejected:** shelf lives come from a table, folded away on the form (C) | Pain point: dates had to be typed for 4 in 5 purchases |
| **Shopping list:** done items, "add this item to stock" (opens Purchase pre-filled), "add all list items to stock", clear done items | **Kept in spirit:** tick off in the shop, then put away checked entries in one step ([Put away design](<design/Recipes, foods and lists/Put away ticked.png>)) | Journey 10. One step for all, because putting away twelve things one form at a time is the slow part |
| **Pages rendered on the server,** no refresh when data changes elsewhere | **Rejected:** every screen is live (J8) | Pain point: a scan on one phone didn't show on another |
| **Userfields, userentities, chores, batteries, prices, labels** | **Left out** | Out of scope (PRD section 7); their purpose was unclear in the UI |

## Tandoor
Tandoor's documentation describes few of its screens. What it does say (docs.tandoor.dev, the shopping and automation pages, checked 2026-12-22):
- **Shopping:** a list is filled from a recipe's menu ("Add to Shoppinglist"), from the meal plan's shopping cart icon, or by hand. Ticking an entry is synced to everyone with the list open. Entries are grouped by supermarket categories in the order the household set, and a food dragged into a category stays there.
- **Meal plan:** several meals per day, each added to the shopping list from the plan.

| In Tandoor | In Gramstock | Why |
|---|---|---|
| Shopping list synced between people while open | **Kept:** every screen is live (G1, J8) | Journey 10: two phones in the shop |
| Add to shopping from the plan | **Kept, made exact:** "add missing from plan" adds what stock doesn't cover, in grams and packages (G2) | Tandoor adds the recipe's ingredients; Gramstock knows the stock |
| Grouping by store area | **Later** (G6, re-check before building) | Keep it small |
| Servings on a recipe, and a recipe used inside another counted in servings | **Rejected:** finished weight in grams, portions in grams per person ([Recipe design](<design/Desktop/Recipe, nutrition on.png>)) | Pain point: one recipe's output could only be an ingredient in servings |
| An ingredient's nutrition silently left out when missing or in another unit | **Rejected:** every gap is shown on screen, named (E6, B8a) | Pain points |

**Not checked:** Tandoor's recipe view, recipe editor, cook mode, food tree and meal plan layout are not described in its docs, and nothing here relies on them. Before the recipe and plan screens are settled, look at them in a running Tandoor (the author's own, or its demo) and record what was seen, with the date.

## What neither has
Each is a reason the screens are designed here rather than copied:
- **Packages as facts on screen:** sealed or opened, frozen or not, each with its own date (D13).
- **Ranges** wherever a category stands for a product (B5, E1a, F6).
- **Grams per person** on one shared meal (F3).
- **Unknown shown as unknown,** naming what is missing, never as zero (E6, F6).
