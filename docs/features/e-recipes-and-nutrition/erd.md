# E. Recipes and nutrition: data model

Part of the [Gramstock ERD](../../erd.md). Requirements: [prd.md](prd.md). Modules: **recipes** (the recipes and cooks), **nutrition** (recipe nutrition, computed).

## Design notes
- **Every ingredient is a food.** An ingredient points at a catalog food: a product, a category, or a **recipe's output product**. A sub-recipe (E5) is simply an ingredient whose food is another recipe's output. One kind of reference covers all three, and a category can mix bought and homemade foods (E5a: "Pasta sauce" holds jarred sauce and homemade tomato sauce).
- **Each recipe owns exactly one output product** in the catalog (`prepared = true`). Recipes creates it with the recipe and keeps its name in step. Through it, the dish can sit in categories, be planned, be bought as leftovers in stock (D12), and get its dates (C). Once a new dish is made, stock, if installed, is asked to give it the leftovers shelf life (E5a, `set_leftovers_shelf_life`). It changes nothing for a dish that has a pick, so it can be repeated. Stock finds that shelf life by its ID (`stock_household_settings.leftovers_shelf_life_id`), so renaming it changes nothing, and makes it, named in the request's locale, when there is none.
- **Ingredients belong to steps** (E1). Each ingredient row names its step; the recipe's full ingredient list is every step's ingredients in step order. A recipe's nutrition, deductions and shopping read the full list, so the steps only decide where each ingredient is shown. Screens add up a food's lines where they list the ingredients together (E1, E11); the stored lines and the API keep them apart.
- **No servings field** (E1). The recipe stores a finished weight once weighed (E2); until then it's the ingredient sum, marked estimated (E3).
- **A recipe is saved whole,** its steps and ingredients with it, under one `updated_at`: two people can't each change half of it. The caller chooses every ID, and positions follow the order sent.
- **A save from an editor carries a type** ([decision](../../decisions/recipes.md#2026-12-28-a-recipe-and-a-template-have-one-type-chosen-when-saved)); importing stores none.
- **What a save needs** ([decision](../../decisions/recipes.md#2026-12-24-what-a-recipe-needs-to-be-saved-and-deleting-one-in-use)): at least one step, text in every step, and no deleted food or dish among the ingredients. A recipe may have no ingredients; it then has no finished weight until weighed. Limits: 4,000 characters of step text, 200 of an ingredient's note, 200 steps, 500 ingredients, and 100,000 characters in each pasted box (E9a). A recipe can be deleted while others use it.
- **A "no cooking" recipe** always uses the ingredient sum, not marked "estimated", and a finished weight can't be saved on it ([decision](../../decisions/recipes.md#2026-12-24-no-cooking-is-a-tick-under-the-finished-weight)).
- **A save spans catalog and recipes,** which can't share a transaction: the dish is made or renamed first, then the recipe is written. Both are repeat-safe, so sending the save again finishes one that failed in between. Until then there is a dish without a recipe. Saves run one at a time, so two can't close a loop between them.
- **The finished weight is computed on read** (E3): the weighed one, else the sum of the ingredients, a millilitre counting as a gram (B8a's middle value). The estimate never changes what cooking takes out of stock. A recipe that is `unconverted` (E9a) has no finished weight.
- **Recipes holds no nutrient data.** Nutrition computes recipe nutrition on read (E4) by walking the ingredient tree through the recipes API. A recipe manager without the nutrition module has no nutrition anywhere.
- **A cook is a record of a batch made.** `recipes_cook` is what stock deductions, leftover packages and plan entries point to. Cooking from the planner (F8) and "cook now" from a recipe both create one.
- **Loops are refused** on write (E5): an ingredient can't be the output of the recipe itself or of any recipe that (at any depth) uses this recipe's output, **and can't be a category that contains, at any depth, such an output**.
- **Loops created later are loud errors.** Catalog doesn't know about recipes, so it can't refuse a membership change that creates a loop (e.g. adding homemade tomato sauce to "Pasta sauce" after a tomato sauce recipe already uses "Pasta sauce"). Recipes looks for loops whenever it reads, scales or cooks a recipe, and gives every recipe in one an error naming the loop ([decision](../../decisions/recipes.md#2026-12-24-recipe-loops-are-looked-for-when-a-recipe-is-read)). Such a recipe can't be calculated, planned or cooked until the loop is removed. Nothing is skipped silently.
- **A template is not a recipe** (E12): it has parts, not ingredients, and no output product, so it can't be planned or cooked itself. Planning a meal from it (F14) makes a recipe with `from_template_id` set, whose ingredients are the foods chosen for that meal; that recipe is not listed among the household's recipes, nor its dish in the food list or the pickers ([decision](../../decisions/recipes.md#2026-12-24-a-template-meals-dish-stays-out-of-the-food-list)).
- **A template is saved whole,** like a recipe, under one `updated_at`, and the caller chooses its ID and its parts'. It has no dish, so a save writes to recipes only and can't make a loop. Any food can be a row or a tick, a recipe's dish too.
- **What a part allows** is each row's ticks, or the row's own food where it has none, each with the row's amount. The screens call a part a group; the code and tables say part.
- **What a template needs to be saved:** at least one part; in each, a name, at least one row, no food allowed twice (nor a product inside a category the part allows), at least as many foods as `min_count`, and `max_count`, if there is one, no less than `min_count`; a category that holds categories has at least one tick; every tick is inside its row's category; every food known and not deleted. Limits: 50 parts, 200 rows in a part, 200 foods allowed in a part, 100 characters of a part's name, 4,000 of its instructions, and a recipe's limits on the name. Two templates may have the same name. A food deleted later, or a tick moved out of its category, stays in the template: reading it says which, and the next save is refused until it is taken out. A deleted food isn't offered; a moved tick still is.
- **The Convert page saves in one operation** (E9c): the foods and amounts, and `unconverted` or `unverified` cleared, refused if the recipe changed since it was read. Ticks aren't stored.
- **Suggested weights are computed, not stored** (E9b): from `original_amount`, `original_unit` and the food's density or average unit weight on each read, so a better density improves them. Converting writes `amount`, which later density changes don't touch.
- **One output per recipe.** A recipe that really makes two things (broth and shredded chicken) isn't supported: nobody can tell how the ingredients' nutrients split between the outputs. Adding outputs later only changes the recipes module (a `recipes_output` table instead of `output_food_id`).

```mermaid
erDiagram
  recipes_recipe ||--o{ recipes_step : has
  recipes_step ||--o{ recipes_ingredient : "puts in"
  recipes_recipe ||--o{ recipes_tag : has
  recipes_recipe ||..|| catalog_food : "output product"
  catalog_food ||..o{ recipes_ingredient : "is"
  recipes_recipe ||--o{ recipes_cook : "made as"
  recipes_container |o--o{ recipes_cook : "weighed in"
  recipes_cook ||..o{ stock_movement : "deducted"
  recipes_cook |o..o| stock_package : "leftovers"
```

## recipes tables

### recipes_recipe
| Field | Type | Notes |
|---|---|---|
| id | id | |
| output_food_id | ref → catalog.food | unique; the prepared product |
| name | text | |
| type | enum(main, side, snack, ingredient), null | E1. Required by an editor's save; null on a pasted recipe not saved since, one from before types, and the recipe of a meal (F14) |
| description | text, null | |
| image_ref | text, null | |
| active_minutes, total_minutes | int, null | |
| no_cooking | bool | E3: always use the ingredient sum |
| finished_weight_g | decimal, null | E2; null = estimated from ingredients |
| finished_weight_set_at | timestamp, null | |
| original_ingredients, original_steps | text, null | E9a: the pasted text, never changed |
| original_text | text, null | K7: the text given to AI, never changed. The two above are the paste screen's boxes |
| original_url | text, null | K7: the link given to AI, never changed. A recipe imported with AI has this or `original_text` |
| unverified | bool | K7: AI converted it and nobody has finished the Convert page (E9c). False by default, and never true together with `unconverted`. Such a recipe is planned, checked against stock and calculated as any other |
| unconverted | bool | E9a: true while any ingredient of a pasted recipe lacks a food or an amount; such a recipe can't be cooked |
| from_template_id | id → recipes_template, null | set on the recipe made for one meal from a template (F14); such a recipe isn't listed among the recipes |
| of_meal | bool | F15: the recipe of a meal logged by name; not listed either |
| archived_at | timestamp, null | |

### recipes_template
E12.
| Field | Type | Notes |
|---|---|---|
| id | id | |
| name | text | |
| type | enum(main, side, snack, ingredient), null | as a recipe's; null only on one from before types |
| archived_at | timestamp, null | |

### recipes_template_part
| Field | Type | Notes |
|---|---|---|
| id | id | |
| template_id | id → recipes_template | |
| position | int | |
| name | text, null | "Garnish"; required on a save. Null only on a part saved before every part had one, which shows its first row's food |
| min_count | int | the fewest of its foods a bowl must have; 0 or more, and no more than it allows |
| max_foods | int, null | `max_count` in the contract: the most one bowl takes, of what is in the house; 1 to 200, at least `min_count`, and it may be more than the foods the part allows. Null: no maximum |
| instructions | text, null | what to do with it |

### recipes_template_row
A category, product or recipe in a part.
| Field | Type | Notes |
|---|---|---|
| part_id | id → recipes_template_part | |
| food_id | ref → catalog.food | a product, a category, or a recipe's output product (E5); primary key with `part_id` |
| position | int | order within the part |
| amount_each | int | where one person's portion of each of its foods starts, above 0, in the measure of the food picked (g or ml) |

### recipes_template_choice
A food ticked in a category's row.
| Field | Type | Notes |
|---|---|---|
| part_id | id → recipes_template_part | |
| food_id | ref → catalog.food | the ticked food; primary key with `part_id`, so a food under two headings is one tick |
| row_food_id | ref → catalog.food | the row it is ticked in: with `part_id`, a `recipes_template_row` |

Ticks have no order: a screen sorts them by name. A row without ticks allows its own food.

### recipes_ingredient
| Field | Type | Notes |
|---|---|---|
| id | id | |
| recipe_id | id → recipes_recipe | |
| step_id | id → recipes_step | the step it goes in at (E1) |
| position | int | order within the step |
| food_id | ref → catalog.food, null | product, category or recipe output; null only on a pasted line not matched yet (E9a) |
| amount | decimal, null | in the food's measure (g or ml); null only when `to_taste`, or while the recipe is not converted (E9a) |
| to_taste | bool | E1c: no amount, on purpose; excluded from nutrition, the finished-weight estimate, deductions and shopping |
| spoon | enum(tsp, tbsp), null | how it was entered ("1 tbsp", B7a); `amount` holds the converted amount |
| spoon_count | decimal, null | the "2" in "2 tbsp" |
| original_text | text, null | E9a, K7: the line as pasted or imported |
| original_amount | decimal, null | K7, E9b: the number in that line, from which a typed weight gives a density (E9c) |
| original_unit | enum(cup, tsp, tbsp, oz, piece, g, ml), null | K7, E9b: its unit. A volume in another unit (fluid ounces, pints) is stored in ml |
| optional | bool | doesn't count for cookable now (E8) |
| note | text, null | "finely chopped" |

### recipes_step
| Field | Type | Notes |
|---|---|---|
| id | id | |
| recipe_id | id → recipes_recipe | |
| position | int | |
| text | text | |
| original_text | text, null | E9a, K7: the paragraph as pasted or imported |
| timers | json | E1: a list of `{name, seconds}` in order; empty when the step has none |

### recipes_tag
| Field | Type | Notes |
|---|---|---|
| recipe_id | id → recipes_recipe | |
| tag | text | free text; the planner reads slot names (E1); primary key with `recipe_id` |

### recipes_container
E2: saved pot and dish weights.
| Field | Type | Notes |
|---|---|---|
| id | id | |
| name | text | "big pot" |
| weight_g | decimal | |

### recipes_cook
A batch made.
| Field | Type | Notes |
|---|---|---|
| id | id | |
| recipe_id | id → recipes_recipe | |
| cooked_at | timestamp | |
| person_id | ref → identity.person, null | |
| batch_g | decimal | the finished weight scaled to what was cooked (F8) |
| scale | decimal | target ÷ finished weight (E7) |
| weighed_gross_g | decimal, null | if the pot was weighed this time (E2) |
| container_id | id → recipes_container, null | |
| plan_entry_id | ref → planner.entry, null | when cooked from the plan |
| undone_at | timestamp, null | F8a; see [D](../d-stock/erd.md) for when undo is allowed |

Built so far without `scale`, `weighed_gross_g`, `container_id` and `plan_entry_id`. Cooks are never deleted: the newest one not undone is the recipe's "last cooked".

The cook's deductions are the `stock_movement` rows with its `cook_id`; its leftovers are the `stock_package` with its `cook_id`.

## Cooking, step by step (E5, F8, D7)
1. Recipes gives the lines of the log: each ingredient with its scaled amount and, for a category with one product in stock, that product. The person changes them: amounts, products, lines left out and extra ones (F8). Nothing about the recipe changes.
2. Recipes expands **the lines** like a recipe's ingredients. For each sub-recipe line, it asks stock how much of that output product is available; that part comes from leftovers (the required lines before the optional ones), the rest is expanded into its own ingredients, scaled, level by level. Everything made for an optional sub-recipe is optional. A dish never kept in stock (B9a) is neither deducted nor expanded, and one with no recipe or ingredients is asked for in full. It then asks stock for a dry run of the deductions. `plan_cook` gives the lines, one entry per package and what is short. If it needs packages past their date, the person is asked, and the dry run leaves out those they won't use (D7a).
3. On confirm: stock applies the deductions and records shortfalls, recipes writes the `recipes_cook`, nutrition saves the batch's values from the lines, and stock adds the leftovers package (batch minus the portions served). The planner then adds the meal to today's plan, or marks the planned one cooked. Optional ingredients are deducted, but a missing one is no shortfall ([decision](../../decisions/recipes.md#2026-12-24-optional-ingredients-are-deducted-and-a-missing-one-is-no-shortfall)). If stock refuses because a package changed, nothing is written and it is planned again ([decision](../../decisions/recipes.md#2026-12-24-a-cook-takes-from-stock-before-it-is-recorded)).
4. Without the stock module, steps 1–3 skip stock: the cook is recorded and nothing is deducted. Without the planner, no meal is added.

Before step 3 writes anything, recipes checks what a later step could refuse (the recipe, the amounts, the leftovers' date), as a workflow can't refuse halfway.

Step 3 runs as the host's **cook workflow** ([overview](../../erd.md#12-running-across-processes-events-request-context-workflows)): the cook's ID and the meal's are created first, every step carries it, and a step repeated after a crash changes nothing. Stock applies a cook's deductions only once per `cook_id`. Undoing (F8a) is a workflow too: stock puts back and takes the leftovers, or refuses; then recipes marks the cook undone. A cook still being saved can't be undone yet.

## nutrition tables

### nutrition_cook_value
A batch's nutrition per 100 g, saved when it's cooked (E4, D12), so leftovers keep it whatever happens to the recipe or the stock later.
| Field | Type | Notes |
|---|---|---|
| cook_id | ref → recipes.cook | |
| nutrient_code | text → nutrition_nutrient | primary key with `cook_id` |
| min, avg, max | decimal | per 100 g of the finished dish; equal when exact |
| partial | bool | true when some ingredient has no value for this nutrient: the numbers are the known part only, 0 when nothing is known |
| could_add | decimal, null | E6: the most the foods without a value could add, per 100 g of the dish; 0 when none lacks one. Null: not saved with the row |

**Without `could_add`** on a partial value, or without a row for a nutrient that `missing` names, the dish holds at most 100 g, or 900 kcal, per 100 g: what the known part leaves of that could be missing ([decision](../../decisions/nutrition-and-planning.md#2027-01-01-a-missing-value-counts-as-the-most-it-could-be)).

The values are worked out from **what was used** (the lines of the log, F8), at the start of the cook, **before stock is deducted**, since using up a package can change a category's range; they use the finished weight as the cook leaves it (E2). A batch cooked before nutrition was installed has no rows, and its leftovers take the recipe's live values.

Every batch cooked while nutrition is installed keeps them, whether or not anyone has nutrition on.

### nutrition_cook
What a batch's values rest on. It names foods by ID, not by name as [a saved day](../f-week-planner/erd.md#nutrition_snapshot_dish) does, since leftovers are still planned and balanced like anything else ([decision](../../decisions/nutrition-and-planning.md#2026-12-29-a-cooked-batch-names-the-foods-behind-its-values-by-id)).
| Field | Type | Notes |
|---|---|---|
| cook_id | ref → recipes.cook | primary key |
| weight_estimated | bool | F11: finished weight was the ingredient sum |
| generic | json | F11: the categories that make it a range |
| spreads | json | E1a, F11: for each of those in the recipe, how wide it makes each nutrient, per 100 g |
| assumed_density | json | F11: ingredients counted with an assumed density (B8a) |
| excluded_to_taste | json | F11: ingredients without an amount (E1c), left out of the values |
| missing | json | E6: per nutrient, the foods with no value for it; empty when all is known |
| group_missing | json | I3: the foods that leave the fruit and vegetables unknown or known in part |

The batch's food-group grams per 100 g are in `nutrition_cook_group` (`cook_id`, `food_group_id`, `min`, `avg`, `max`, `partial`, `could_add`; a category holding foods in and out of the group gives a range). A batch with neither a row nor `group_missing` was cooked before they were kept, and counts them as its recipe has them now.

**Deleted when no longer needed,** so these rows don't pile up: at the day-end workflow, nutrition deletes a cook's rows once (1) stock has no live package from that cook (all eaten or binned) and (2) every plan day that ate from it has been saved (F10 copies the values into the day's snapshot). No new foods are created per cook: every batch of a recipe is the same output product; only these values are per cook.

## Computed by nutrition (no tables)
| Value | Rule |
|---|---|
| Nutrient total of a recipe | Σ ingredient amount ÷ 100 × the ingredient's per-100 value, over ingredients with an amount, optional ones included; `to_taste` ingredients are listed as excluded (E1c). A category gives min, average and max (B5); a sub-recipe gives its own per-100 values, recursively |
| Ingredient amount in the food's measure | the line's amount, converted through spoons (B7a) and, across g and ml, the food's density; with none set, the assumed density (B8a), giving a min–avg–max amount instead of one number |
| Per 100 g of finished dish (E4) | total ÷ finished weight × 100. Finished weight = the one recipes gives: `finished_weight_g`, else the ingredient sum it estimates (E3), in which a ml with no density counts as 1 g. The estimate stays one number: and the recipe says its weight is estimated (F11) ([decision](../../decisions/nutrition-and-planning.md#2026-12-26-nutrition-uses-the-finished-weight-recipes-gives)) |
| Range contributions (E1a) | for each generic ingredient and each assumed-density ingredient, (max − min) of its share, per nutrient |
| Missing values (E6) | per nutrient: the ingredients, at any depth, with no value for it, and the most each could add: its amount ÷ 100 × its bound. The value is the known range, the foods missing and the sum of what they could add, which is never mixed into the range or its average |
| A dish inside a category (E5a) | counts with its recipe's values; a nutrient its recipe knows only in part is one it lacks, as for any product (B5a) |
| Template's bowl (E12) | per part and nutrient: a part takes n of the foods stock has enough of or can make (E8), up to `max_count` (all of them without one): the lowest is the n smallest contributions (value per 100 × the amount), the highest the n largest, the average n × their mean; the parts add up. Where the house has fewer than `min_count`, the rest of the minimum is worked out the same way over the part's other foods and added. Without stock, n is `max_count`, or all of them, over all the part may use. A part with a minimum of 0 and nothing in the house is left out. A food with no value adds nothing to the lowest, may add up to its bound (E6) to the highest, and is named |
| Can't calculate (E6) | the ingredients, at any depth, pasted and still without a weight (E9a), or in a loop, with what each is missing; then every nutrient is unknown. Nothing is calculated from a recipe with no ingredients that have an amount. Used in another recipe or a category, the dish of such a recipe, or of a deleted one, is a food with no values. A missing density never causes this (B8a) |

## Computed by recipes with stock (no tables)
- **Cookable now / missing 1 / missing 2** (E8), for one batch:
  - The required amounts are added up per food over every line and level. Optional ingredients and foods never stocked (B9a) are left out, and so are expired packages (past their use by); overdue ones count.
  - A dish comes from its own stock first. What is short is made from its recipe's ingredients, scaled, level by level. A dish whose recipe is deleted or has no ingredients can't be made, so it is missing itself.
  - **One package is never counted twice.** A product and a category holding it draw on the same packages, so the foods are matched to products: exact products first, then categories, moving an earlier food to another of its products where that helps a later one. Matching them one after another without moving would call some cookable batches short. Stock's deductions use the same rule (`shareOut` in `shared/`), over packages.
  - **Food past its date** (E8a): the page, cook mode and the confirmation read the packages from the cook's dry run, so they say what cooking would do. The dry run is made first with only sub-recipe dishes still in date, and again with the others only if that relies on old food or is short.
  - One read of stock (`available_many`) serves a whole recipe list, templates included.
- **Cookable now for a template** (E8, E12), for one person's bowl; parts with a minimum of 0 are left out:
  - A deleted food doesn't count, whatever is left of it: planning a meal doesn't offer it (F14).
  - A choice that stock doesn't cover by itself is dropped. A choice is held against stock as a recipe's ingredient is, so sharing, categories and dishes follow the rules above. A dish whose recipe is in a loop counts only through its own stock.
  - A part is filled when `min_count` of its foods are covered at once, together with the parts already filled, no product serving two foods of the same part. Parts are taken in order and other combinations are tried before one is called missing, so the later part falls short. A part that is short of any of its foods is one missing part.
  - Only parts that could draw on the same stock are tried together. Combinations are limited to 2,000 a template; beyond that the answer is null, not a guess.
  - A template whose parts all have a minimum of 0 is cookable, as nothing in it is required.
- **What stock has for a template** (`check_template_stock`, E12), for a multiplier of one person's bowl: a number above 0 with at most 3 decimals, so that every amount, a whole number times it, keeps to the 3 decimals an amount may have.
  - It gives the parts that can't be filled to their minimum, worked out as above from the multiplied amounts, so at 1x it always agrees with "cookable now".
  - For each part, those with a minimum of 0 too, it gives every food that isn't deleted: the amount needed, what is in stock and how much of that is frozen, expired packages apart with their date, the first date, whether it is overdue, and whether it covers the amount, from stock or by making it. Each food is judged by itself, so two parts can both count one that is enough for only one of them; the parts that can't be filled take that into account.
  - Foods are in the order a bowl is filled in (F14, below), expired ones last. Dates are judged on the household's today, which it gives too.
  - Null without the stock module.

## Made by recipes for the planner (F14)
A meal from a template cooks a recipe of its own, a **bowl**: `from_template_id` is set, and the recipe and its dish live and die with the meal.
- **Filling** (`fill_template`): for a day, a number of people and the meals before, each part's foods in the order they are offered, and those it takes.
  - The meals before take their share first, as in the plan's own check (F9), from the packages that go off first. What they leave is judged against the meal's day (`available_on`, D).
  - A food is offered as in date, needing frozen packages, needing ones past their date, or short, in that order; within each, soonest date first, and among short ones the one that gets furthest. A deleted food, or a dish whose recipe is in a loop, isn't offered.
  - Every part is filled to its minimum first, by the same search as "cookable now", and only then, in the template's order, up to its maximum, or all it allows without one, with foods that cover everyone. So an extra never takes what another part needs. A part still short of its minimum takes its next best foods, whether or not there is enough.
- **Its recipe:** one step for each part that has a food, holding everyone's amounts. The step is the part's instructions, or the names of its foods when it has none. `no_cooking` is set, because a portion is the sum of its amounts, so the batch always weighs what went in.
- **Two names:** the recipe has the template's, which the plan shows; the dish has the date as well, in the language of whoever planned it. It is the one recipe whose dish isn't named after it.
- **Made in two calls.** The first checks the bowl and works out the whole recipe, IDs included; the second writes it. The host saves the first one's answer, so a retry doesn't depend on a template or food that changed meanwhile.
- `create_recipe`'s counterparts `update_recipe` and `archive_recipe` refuse a bowl: it changes only with its meal.

## A meal logged by name or from a template (F15)
It cooks a recipe of its own too ([decision](../../decisions/recipes.md#2026-12-29-a-meal-logged-by-name-has-a-recipe-of-its-own)), with `of_meal` set and no template. It is treated as a bowl everywhere: not listed, nothing made from it, refused by `update_recipe` and `archive_recipe`, and deleted with its meal.
- **Its recipe** has one step, the names of the foods, and the amounts that went in. `no_cooking` is set. The recipe has the typed name and its dish the date as well.
- **From a template** it has `from_template_id` and not `of_meal`, the template's name, and what was used, which needn't be what the template allows: it is a bowl like any other. Undoing its cook deletes it unless its meal stays on the plan. `template_meal` says what to ask: for each group, the products in the house among its foods, else its foods, and the one to fill in when there is only one.
- **Before it exists** (`plan_meal`), recipes says what stock would take for those foods, and plans the leftovers of a dish without a shelf life, so their date is typed.

## Open questions
1. **How an amount is stored as it was typed,** once units other than the food's own are offered ([decision](../../decisions/recipes.md#2026-12-24-an-ingredient-is-typed-in-its-foods-own-unit-for-now)). `spoon` and `spoon_count` can't hold "200 ml" of a food in grams; `entered_unit` and `entered_amount` would.
2. **Built but not confirmed by the product owner:**
   - A recipe that uses one in a loop, without being in it, names the loop too and can't be scaled.
   - A deleted recipe is in no loop.
3. **Built in the screens but not confirmed by the product owner:**
   - Ingredients open their food's panel on the recipe's page only, not in the editor.
   - The tab chosen in the panel stays for the next ingredient while the recipe's page is open.
   - Closing the food's panel, or choosing another ingredient, drops changes not yet saved without asking, as leaving the food form does.
   - The editor says what is wrong only once Save has been pressed, except a deleted food, which it names at once.
   - A scaled amount is shown in whole grams or millilitres from 10, and with one decimal below.
   - A recipe's page says under a food that it is optional, or deleted.
   - A category made on an ingredient is given g or ml in the place of the unit, g until changed.
   - In the ingredient list, the different notes of the lines added up are all shown under the food. When only some of those lines are optional, the amount includes them and a note says how much of it is optional; what the list says is in stock is held against the rest, as "cookable now" is.
4. **Built in "cookable now" but not confirmed by the product owner:**
   - Where a food's need over every line and level is more than its own line says, or its stock is shared with another line, a short ingredient also says "have 300 g of 500 g" under its name, as the two numbers beside it don't show that.
   - An optional ingredient that is short says so without a warning, and isn't counted as missing.
   - "300 g in the freezer" is shown under a food whenever some of its stock is frozen.
   - A recipe with no ingredients, or in a loop, says nothing about stock: it isn't "cookable now".
5. **Built for food past its date but not confirmed by the product owner** (D7a, E8a):
   - An optional ingredient that only an old package covers gives no warning on the recipe's page, but is asked about before cooking.
   - An old package of a sub-recipe's dish isn't used while the dish can be made from ingredients in date.
   - The answers stay in the browser tab for that day, until the cook is saved, stopped or cancelled. Cook mode isn't interrupted once it has started: what turns up later is asked in the confirmation.
   - After "Don't use it", a page lists what is still missing, with "Back to the recipe" and "Cook anyway".
6. **Look-alike names from the editor** (B15). A recipe's name, which becomes a food, is not checked against the foods there are, and a category typed on a line is matched by the letters typed, not by word order. The design shows no warning.
7. **A dish without a recipe.** If a create fails after the dish was made and is never sent again, the dish stays in the food list and nothing can delete it.

## Events
- `recipes.recipe.changed`: nutrition drops cached values for the recipe and every recipe above it.
- `recipes.template.changed`: a template was made, saved or deleted.
- `recipes.cook.recorded`
