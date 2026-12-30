# planner

The week plan ([F](../../docs/features/f-week-planner/prd.md)).

| Folder | What it holds |
|---|---|
| `src/` | `@gramstock/planner`: the rules, `createPlanner({ storage, catalog, identity, recipes, nutrition })`, and the HTTP router |
| `contract/` | `@gramstock/planner-contract`: records, views, refusal codes, events, HTTP routes, ports to other modules, the storage port and its test suite |
| `adapters/memory/` | `@gramstock/planner-memory`: the storage port kept in memory |
| `adapters/sqlite/` | `@gramstock/planner-sqlite`: the storage port on SQLite through Drizzle, with its migrations |
| `ui/` | `@gramstock/planner-ui`: the plan with its day marks and weeks against targets (F6), its panels (cooking, eating and undoing a meal in them, and a week's breakdown), "Add to plan", skipped meals, the meal shares, today's meals on Home (H1, `ui/src/today-meals.tsx`), slot and week start settings and the usual portion box, in English and Dutch |
| `tests/` | the module's tests |

## What it does so far
- **Set up:** `setUp` makes the meal slots (breakfast, lunch, dinner, snacks, in the household's language) and the first day of the week usual in its country, if the plan has none. Only the host calls it, at every start.
- **Meals:** a recipe to cook, leftovers of a batch planned in the week before, or a food, with who eats and how many grams each. Added, changed (who eats, grams, extra) and removed, from today on. A meal others are eaten from stays until they are removed.
- **Correcting a day gone by** (F10a): `addPastEntry`, `correctEntry` and `removePastEntry` change its meals, cooked ones too, and never stock. The [host](../../host/README.md) runs them with skips on those days, so that what was saved of the day is corrected with the plan. A portion that is changed is typed, and no longer counts as weighed.
- **A meal from a template** (F14): `suggestBowl` has recipes fill the template with what the meals before it leave. The [host](../../host/README.md) adds the meal together with its own recipe and dish, and removes them together (`addBowl` and `removeMeal` in `MealWorkflows`); on the plan it is a recipe to cook like any other.
- **Cooked and eaten:** a cook of a planned meal makes who ate its portions; leftovers and foods are marked eaten, leftovers once their batch is cooked. Stock changes with it, so the [host](../../host/README.md) runs these (`MealWorkflows` in the contract); undoing returns the meal to planned (F8, F8a). The Cook button of a meal whose recipe isn't converted, or isn't verified, opens the recipe's Convert page, which goes on to cooking that meal (E9c).
- **Automatic portions** (F3), with the nutrition module: a portion of `auto` origin is worked out each time the plan is read, and takes the place of the stored grams in batch sizes, the stock check and the week's figures. A day that can't be balanced, and a plan without nutrition, keeps the stored grams. A meal outside the week with such a portion has its whole day read. Cooking a meal stores what the meals eaten from its batch came to before stock changed; undoing frees them. `previewPortions` says what a meal being added or changed would get, and why a day can't be balanced.
- **Days that have ended** (F10), for the host: `settleDay` stores what a day's automatic portions come to, `dayToSave` gives its meals with everyone's grams and skipped share, and `cooksToCome` says which cooked batches are still to be eaten from.
- **A meal logged for an earlier day** (F15): the host asks `checkPastPlace` whether it can be added there, before anything is written.
- **Skipped meals** (F2a): a slot of a day a person eats but doesn't log, on any day. Nobody both eats and skips in one slot.
- **Meal shares** (F3a): each person's own percentage per slot, with nutrition on. The planner turns them and the skips into numbers nutrition takes: how much of a day is skipped, and each meal's part of it (`src/shares.ts`).
- **The week:** seven days from the household's first day, each cook with its batch size (the portions, and the extra or what is eaten from it later, whichever is more), and what stock can't cover for meals from today on, earlier meals first. A removed person drops out of the meals to come.
- **Nutrition** (F6), with the nutrition module: `getWeekNutrition` sends each person who has it on, their meals from today on with their grams, and answers with nutrition's totals and the names of the foods in them. A day gone by isn't worked out: nutrition answers it from what was saved, with the names foods had then, or says that nothing was saved for a person. A week also carries nutrition's flags against the limits (F7). Refused to someone with nutrition off.
- **Screens:** the week (a day at a time on a phone), adding and changing a meal in a panel, where each portion says where its grams come from (`ui/src/portions.tsx`, `ui/src/portion-preview.tsx`) and a template shows its bowl to swap foods in (`ui/src/bowl-fields.tsx`; what is in each place is worked out in `ui/src/bowl.ts`), "Add to plan" from a recipe or a template, an organiser's settings and each person's meal shares (`ui/src/slot-shares-card.tsx`). A meal is skipped from a slot's "+" or from a planned meal; when everyone on that meal skips it instead, it comes off the plan. A cooked meal is only shown. A past one is shown until "Correct this meal": who ate and how much is then typed, "+" adds to a past day too, and the panel says that stock doesn’t change. A week's breakdown lists the flags (`ui/src/flags.tsx`), and a line under the week counts the WHO guidelines not met.
- **Who may:** reading needs `planner:read`, writing `planner:write`; the slots, the week start and usual portions are an organiser's.
- **Events:** `planner.day.changed` (the date) and `planner.settings.changed`, kept 30 days.
- **Without recipes** only foods can be planned, and nothing is checked against stock.

## Not built yet
Logging a meal (F15), and copying weeks and trends (F12, F13).
