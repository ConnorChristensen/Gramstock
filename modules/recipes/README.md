# recipes

Recipes ([E](../../docs/features/e-recipes-and-nutrition/prd.md)): steps that hold their ingredients, each recipe's dish in the food list, nesting without loops, the finished weight and scaling; and templates, which say what a meal is made of. No nutrition: that is the nutrition module's.

It needs the catalog, and uses stock when there is one (without it there is no "cookable now"). The logic runs on a storage port, so it works with any adapter that passes the storage suite.

| Folder | What it holds |
|---|---|
| `contract/` | `@gramstock/recipes-contract`: records, inputs, refusal codes, events, HTTP routes, the catalog and stock ports, the storage port and its test suite |
| `src/` | `@gramstock/recipes`: the rules, `createRecipes({ storage, catalog, stock? })` |
| `adapters/memory/` | `@gramstock/recipes-memory`: the storage port kept in memory |
| `adapters/sqlite/` | `@gramstock/recipes-sqlite`: the storage port on SQLite through Drizzle, with its migrations |
| `ui/` | `@gramstock/recipes-ui`: the recipe list, page and editors ([ui/README.md](ui/README.md)) |
| `tests/` | the module's tests |

## What it does so far
E1 (with its type), E2, E3, E5 (refusing and finding loops), E7, E8's "cookable now", F8 and F8a, F15's Log a meal for a recipe, a template or any name, today or up to six days back, E11's cook mode, over HTTP and on [screens](ui/README.md). E12's templates, over HTTP and on screen, and the recipe of a meal made from one (F14), which the planner and the host ask for.

- **Saving:** `createRecipe` and `updateRecipe` save a recipe whole. The caller chooses every ID, a step's and an ingredient's too. An ingredient names its step, and its place in the step follows the order sent. An update carries `expected_updated_at`.
- **A recipe AI converted** (K7) is created with `ai_import`, the text or link it was given: that and each step's and line's originals are kept, never changed by a later save, and the recipe is `unverified`. Without `ai_import`, originals are refused.
- **The dish:** the recipe's output is a `prepared` product (loose, in grams) that the catalog makes or renames first; then the recipe is written. Both are repeat-safe, so **sending the save again finishes one that failed in between.** `archiveRecipe` archives both; nothing is erased.
- **Pasted recipes** (E9a, `src/import.ts`): `readPasted` says what two pasted boxes would become and writes nothing; `importRecipe` saves them with the text, byte for byte, and each step's and line's own, and sending the same name and texts again changes nothing. The parser is in `src/paste/`, pure; the food is found by name among the household's foods. A recipe with a line lacking a food or an amount is `unconverted`: everything that calculates sees it without ingredients (`src/usable.ts`), and `planCook` and `checkCook` refuse it. `updateRecipe` saves it part by part and ends the mark once every line has both.
- **Refused:** no steps, an unknown or deleted food, an amount that isn't above 0, a finished weight on a "no cooking" recipe, and a loop, with its path.
- **Finished weight:** the weighed one, else the sum of the ingredients (1 ml counting as 1 g, B8a), marked estimated. A "no cooking" recipe always uses the sum and isn't marked, as there is nothing to weigh.
- **Loops** are never stored: each read looks for them ([decision](../../docs/decisions/recipes.md#2026-12-24-recipe-loops-are-looked-for-when-a-recipe-is-read)). A recipe that is in one, or uses one, carries it in `loop` and can't be scaled. A deleted recipe is in none.
- **What was used** (F8): `planCook` answers with one row per food of the recipe and takes the lines used in their place (`cook-lines.ts`). A sub-recipe among them is expanded like an ingredient (E5).
- **Scaling:** `scaleRecipe` gives each amount × target ÷ finished weight, rounded to the nearest thousandth.
- **Cookable now** (E8): `cookableNow` gives every recipe's missing foods for a batch of its finished weight, and every template's parts that can't be filled for one person, asking stock once for all of them, expired packages left out; `checkStock` gives, for one recipe and batch size, what stock has for each ingredient. The calculation is in `src/cookable.ts`; for a template, `src/cookable-template.ts` tries the foods of its parts together, and answers null when there are too many combinations. Both answer null without stock, and say nothing of a recipe in a loop or without ingredients.
- **A run of meals** (F9): `checkMeals` says for each meal what stock can't cover, each taking its share before the next, so two meals can't both count the same package (`src/meals.ts`).
- **Cooking** (F8, F8a): `planCook` says what a batch would take from stock, package by package, and writes nothing (`src/cook-plan.ts`). It marks each package past its date that the batch needs (`past`, D7a, E8a) and leaves out those the person won't use (`without`); a cook names the ones they will (`past_date_ok`). `checkCook` refuses what couldn't be finished, `recordCook` records the batch (saving the finished weight if asked, E2), `markCookUndone` undoes the record and `checkUndo` says why stock won't. Taking from stock, recording and keeping leftovers span two modules, so the [host](../../host/README.md) runs them, behind the module's `POST /cooks` and `POST /cooks/{cook_id}/undo` (`CookWorkflows` in the contract). A cook of a planned meal names it, and the host marks it on the plan.
- **Converting** (E9c): `convertRecipe` takes the food and amount of every line and clears `unconverted` or `unverified`, keeping the originals. Nothing else clears `unverified`.
- **Templates** (E12, `src/templates.ts`): `createTemplate` and `updateTemplate` save one whole, parts and the foods they may use included, with the caller's IDs and `expected_updated_at` as for a recipe; `archiveTemplate`, `getTemplate` and `listTemplates` do the rest. A part, which the screens call a group, has a name, a minimum and, optionally, a maximum of foods in one bowl, and rows of categories, products and dishes, each with its amount: a whole number in that food's own unit ([decision](../../docs/decisions/recipes.md#2026-12-24-a-templates-amounts-are-in-each-foods-own-unit)). A row of a category that holds categories also lists the foods ticked in it (`allowedFoods` in the contract says what a part's rows allow). A food moved out of its row's category since is named in `moved_foods`, which the next save refuses. A template has no dish, so a save writes to this module only. `deleted_food_ids` names its foods deleted since, which block the next save. `checkTemplateStock` says what stock has today of each food it may use, for a multiple of one person's bowl, expired packages apart (`src/template-stock.ts`); its missing parts at 1x are those of `cookableNow`.
- **A meal from a template** (F14, `src/bowls.ts`): `fillTemplate` offers and picks foods for a meal, once the meals before it have had theirs (the calculation is `src/bowl.ts`). `prepareBowl` checks what the person settled on and works out its recipe, `createBowl` writes it, and `archiveBowl` deletes it with its meal; the host's workflows call these three. Such a recipe has `from_template_id`, isn't listed, and can't be edited or deleted by itself.
- **Logging a template** (F15): `templateMeal` says for each group which products in the house it could have been, and which to fill in when there is only one. The meal logged gets a recipe as a bowl does (`createMealRecipe` with its `template_id`).
- **Events:** `recipes.recipe.changed` for every create, save and delete, `recipes.template.changed` likewise, and `recipes.cook.recorded` and `recipes.cook.undone`, kept 30 days. A module that missed them reads `listRecipes` and `listTemplates`.
- **HTTP:** the host mounts `createRecipesRouter(recipes, workflows)` at `/recipes` ([host](../../host/README.md)); every route is in `contract/openapi.json`.

## Not built yet
"missing 1" and "missing 2" filters (E8), images, times, tags, "to taste", spoons, unit counts (B7).

## Using it
```ts
const recipes = createRecipes({ storage: createMemoryStorage(), catalog });
await recipes.createRecipe(context, { id, output_food_id, name: "Test Chili", steps: [{ id: step, text: "Fry" }], ingredients: [{ id: line, step_id: step, food_id: onions, amount: 200 }] });
```
Failures throw `RecipesFailure`, whose `error` is a code with typed parameters. After a change to the contract's routes or events, run `bun run contracts`.
