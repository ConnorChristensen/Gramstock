# nutrition

Nutrition facts and who tracks them ([A4](../../docs/features/a-accounts-and-households/prd.md), [B3](../../docs/features/b-foods/prd.md)).

| Folder | What it holds |
|---|---|
| `src/` | `@gramstock/nutrition`: the rules, `createNutrition({ storage, catalog, identity, stock, recipes })`, and the HTTP router |
| `contract/` | `@gramstock/nutrition-contract`: the built-in nutrients, records, views, refusal codes, events, HTTP routes, ports to other modules, the storage port and its test suite |
| `adapters/memory/` | `@gramstock/nutrition-memory`: the storage port kept in memory |
| `adapters/sqlite/` | `@gramstock/nutrition-sqlite`: the storage port on SQLite through Drizzle, with its migrations |
| `ui/` | `@gramstock/nutrition-ui`: the nutrition and targets card and the energy unit card of the personal settings and the nutrition cards of a recipe's and a template's page, in English and Dutch |
| `tests/` | the module's tests |

## What it does so far
- **On or off** (A4): each person turns nutrition on for themselves. While it is off, every read or write of a figure for them is refused with `nutrition_off`. The household can ask who has it on.
- **Energy unit** (L5): kcal or kJ per person; until one is chosen, the usual one of the household's country.
- **Targets** (I1): each person's own kcal, protein, carbs and fat to aim for, from the household's today on, and how close counts for their marks (10 % and 20 % until changed). Someone with nutrition off sets none, and theirs aren't shown.
- **Limits and minima** (I1, I2): salt, saturated fat, total fat, fibre, fruit and vegetables and sugars. Turning nutrition on fills in [WHO's](src/data/guideline-who-2026-01.json) (none for sugars); a person's changes apply from that day.
- **Food groups** (I3): the fruit and vegetables are the foods inside the household's two special categories (B20), at any depth. Nothing is stored or guessed.
- **Flags** (F7): grams of fruit and vegetables are followed through categories and recipes, and kept with a cooked batch. A week's average per day, over the days with a meal and none skipped, is met, not met, could go either way or not checked against each limit and minimum.
- **Totals** (F6, F6a, F11): given each person's meals and grams, every nutrient's exact value per day, a mark against each target by the person's own percentages, and the week over every day with a meal, with what makes it a range and what it rests on. A cooked batch is valued as it was cooked.
- **Automatic portions** (F3): for one person and day, the grams of the meals that aren't fixed, chosen together toward their targets and rounded to 10 g; or why the day can't be balanced, naming the meals and foods that lack a value where what could be missing is more than counts as on target. With meal shares (F3a) each meal keeps close to its share of the day.
- **Skipped meals** (F2a): a day is given how much of it isn't logged, which lowers every target for portions, marks and the week.
- **Past days** (F10): a day that has ended is saved as it is then, each meal's values per 100 g with the names behind them, the grams of those with nutrition on and what they skipped. `totals` reads saved days, and nothing that changes later changes them. Days are due from the day saving was first installed and someone had nutrition on, and the [host](../../host/README.md) saves each once it has ended.
- **Corrections** (F10a): on a saved day, who ate a meal and how much can change, meals can be added or removed, and a skip added or ended. A meal that was saved keeps its values; an added one has those of the moment it is added. Whether each plate was weighed (F11) is kept, and a week says whether all, some or none were.
- **A food's values** (B3): per 100 g or ml of a product, saved as a whole, each with where it came from, and with the unit it is per 100 of when that isn't the product's (a label per 100 g of a food in ml). Those are converted by the density on each read, a range while none is set (B8a). A nutrient with no value counts as a range, never as 0 (below). A category's values are defaults (below). A dish takes none. Per 100 g, at most 100 g of a nutrient and 900 kcal.
- **Default values** (B5b): a category's own values are used by the products inside it for each nutrient they lack: the nearest category's, from categories in the same measure that aren't archived; none at all where the nearest disagree on any. Worked out on each read, never stored on the product, and never from a range. `getFoodDefaults` answers for a food not saved yet.
- **A category's range** (B5, B5a): for any food, its figures per 100 g or ml. A category's are, for each nutrient on its own, the lowest, highest and mean over the products inside it, at any depth and not archived, that have it: those in stock, or all of them when none in stock does or stock isn't installed; with none, the category's own default, else only bounded. A product measured the other way counts through its density (its own or its categories'), or with none as a range at 1 g/ml ± 15 %, and is named. A dish inside one counts with its recipe's values.
- **Missing values** (E6): a food without a value for a nutrient adds the most it could hold, by how much of it there is ([bounds](src/calc/bounds.ts)), kept apart from the known range, and is named. It applies to every figure here, and a day's mark or a flag stands only if the most that could be missing wouldn't change it. Only a recipe that can't be calculated is unknown.
- **A recipe** (E4, E6): per 100 g of finished dish, through sub-recipes to any depth, each nutrient on its own, with what each generic ingredient adds to the range (E1a). One in a loop, unconverted or without ingredients says which.
- **A template's bowl** (E12): a range over the foods each part could take today, per bowl times a multiplier: those in the house up to the part's maximum, and any it allows for what is short of its minimum.
- **A cooked batch** (E4, D12): its values per 100 g, from what was used over what was made (F8), or else as the recipe had them when the cook started, with what they rest on, kept by the cook's ID and deleted when the cook is undone, or once a saved day has left no package of it and no meal that eats it. Its leftovers count with them; anywhere else the dish has its recipe's live values, and so does a batch with none saved.
- **Data gaps** (B11): the products, not archived and not a dish, that lack a value their categories don't give either, and which nutrients. Worked out on each read.
- **Who may:** reading needs `nutrition:read`, writing `nutrition:write`. A person changes only their own settings.
- **Events:** `nutrition.day.changed` (the date), `nutrition.food_values.changed` (the food), `nutrition.cook_values.changed` (the cook) and `nutrition.settings.changed` (the person), kept 30 days.

## Searching USDA
Searching USDA's foods isn't here: it is the food form's and [sources/usda-fdc](../../sources/usda-fdc/README.md)'s; this module only stores the values picked.
