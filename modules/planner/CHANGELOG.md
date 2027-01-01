# Changelog: planner

Versions follow semantic versioning; a breaking contract change is a new major version (ERD section 3).

## Unreleased
- Contract version 0.21.0, breaking: a week of nutrition is as nutrition 0.18.0 answers it: no day is left out for a missing value, and the range includes what could be missing (E6). Screens say which foods lack a value.
- Contract version 0.20.0: a meal says whether its recipe is `unverified`. Screens: the Cook buttons of such a meal, and of one not converted, open the Convert page, which goes on with the meal (E9c).
- Screens: today's meals for Home, with everyone's grams, whose batch it is, what is missing and "Cooked" (H1).
- Screens: `log-plan` hands over the meals of the weeks a meal can be logged for, not only the current one (F15).
- Contract version 0.19.0: `checkPastPlace`, called in process by the host, refuses what a meal of a day gone by can't be added to (F15).
- Screens: a meal's Cook leads to Log a meal (F15); `log-plan` gives a shell the slots, meals and people that page needs, in place of `meal-to-cook`.
- Contract version 0.18.0, breaking: `addPastEntry`, `correctEntry` and `removePastEntry` under `/past-entries`, and `skipMeal` and `undoSkip` on past days, all run by the host (`MealWorkflows` gains them), which corrects what was saved of the day (F10a). A week of nutrition carries `plates_weighed`, as nutrition 0.14.0 does.
- Contract version 0.17.0, breaking: correcting a past day (F10a). `addPastEntry`, `correctEntry` and `removePastEntry`, with the refusal `day_not_past`; `skipMeal` and `undoSkip` work on days gone by. A portion keeps whether its plate was weighed (`plate_weighed`, F11), which a cooked meal is told with `plates_weighed` and `dayToSave` hands on. The SQLite adapter gains a migration.
- Contract version 0.16.0, breaking: `getWeekNutrition` shows days gone by as they were saved (F10), and its `not_saved` names a person and a date.
- Contract version 0.15.0: `settleDay`, `dayToSave`, `mealDay` and `cooksToCome`, called in process by the host's workflows, for saving days that have ended (F10).
- Screens: a week's breakdown lists the flags against the limits, saying which food has no value or is a guess, and a line under the week counts the WHO guidelines not met (F7).
- Contract version 0.14.0, breaking: a week of `getWeekNutrition` carries nutrition's flags and may have a null `per_day`, and a day has `fruit_veg`, as nutrition 0.11.0 does.
- Contract version 0.13.0, breaking: a filled template's part may have a null `max_count`, as recipes 0.21.0 does.
- Contract version 0.12.0: a filled template's `template` carries its `type`, as recipes 0.20.0 does.
- Contract version 0.11.0, breaking: a filled template's part carries `first_food_id` in place of `kind` and `category_id`, as recipes' `BowlPartView` does.
- Contract version 0.10.0, breaking: a filled template's part carries `min_count` and `max_count` in place of `pick_count` and `optional`. Screens: a place in a bowl can be left out while the part keeps its minimum, and a meal can have more of a part than was in the house (F14).
- Screens: the add panel's recipe and food boxes list exactly what is typed first.
- Screens: skipping a meal from a slot's "+" or a planned meal, a "Skipped" line with undo, "How you spread your day" in settings, and a week's breakdown that says how many skipped meals aren't counted (F2a, F3a, F6a).
- Contract version 0.9.0: skipped meals and meal shares (F2a, F3a). `skipMeal` and `undoSkip`, refused with `has_meal` for someone with a meal in the slot; planning a meal ends a skip. A week has its `skips`. `getSlotShares` and `setSlotShares`, your own, with nutrition on. Storage gains `listSlotShares`, `setSlotShares`, `listSkips`, `insertSkip` and `deleteSkip`, and the SQLite adapter a migration.
- Screens: a portion says whether it is "Automatic", "Set by you" or the "Usual portion", and can be put back; a day that can't be balanced names the meal and the food. A template's panel has each person's grams, and each person's amount of each food follows them (F3, F14).
- Contract version 0.8.0: automatic portions (F3). A portion's `origin` gains `auto`, worked out by nutrition each time the plan is read; `previewPortions` says what a meal being added or changed would get; `addBowl` takes the automatic and typed portions. `checkCooked` returns the automatic portions as they are, which `markCooked` takes as `settled`. The nutrition port also needs `autoPortions`, and the recipes port `prepareBowl`.
- Contract version 0.7.0: a package of `planEat` carries `date_origin`. Screens: a worked-out date says "estimated" when choosing a bowl's foods and in the question about food past its date (C11).
- Contract version 0.6.0, breaking: a meal's food past its date is `expired` or `overdue`; `unknown_type` is gone, as every product says what its date means (C2).
- Screens: a week's breakdown, a panel from "See breakdown" or a phone's week card (F6, F6a, F11).
- Screens: with nutrition on, the plan has each person's day marks, their week with the mix, grams and average energy, and a select to see one person's meals in grams (F6).
- Contract version 0.5.0: `getWeekNutrition`, a week against the targets of each person who has nutrition on (F6). `createPlanner` takes `nutrition`, a port that may be left out. New refusal `nutrition_off`.
- Screens: the Cook button of a meal whose recipe isn't converted opens the recipe's editor, and `PlanView` can open with a meal (`meal`), which the editor returns to (E9a).
- Contract version 0.4.0: a meal says whether it cooks a recipe that isn't converted (`unconverted`, E9a). Screens: such a recipe can be planned without a finished weight, is marked in the plan and offers no cooking.
- Screens: "Add to plan" on a template's page opens the plan with the template chosen (E12, F14).
- Screens: a template is found among the recipes and fills a bowl, whose foods can be swapped, left out and put back (F14).
- Contract version 0.3.0: a meal from a template (F14). `suggestBowl` fills one for a day, slot and people; the host's `addBowl` plans it with a recipe of its own, and removing a meal goes through its `removeMeal`. `createPlannerRouter` needs both. New refusal `recipes_refused`.
- Screens: a planned meal offers Start cooking and Cooked, or Eaten, with the question about food past its date, and undo (F8, F8a, D7a).
- Contract version 0.2.0: meals are marked cooked, with who ate, or eaten, and unmarked. Routes to plan, do and undo eating, which the host runs (`MealWorkflows`); `createPlannerRouter` takes them (F8, F8a).
- A meal says which cook it is of (`cook_id`), and a cooked batch's grams still free are what was made less what is taken (F5).
- Leftovers show how many grams of each batch are still free: its extra, less what other meals eat from it (`left_g` on a batch) (F5).
- Leftovers eaten from a batch take from its extra first, and a meal says how much later meals eat from it (`later_g`) (F4).
- Screens: "Make about" is a multiplier of the recipe with the grams it yields; the recipe and food are searchable selects, and only recipes with a finished weight are offered (F4).
- Screens: the week plan, adding and changing meals, "Add to plan" on a recipe, meal slot and week start settings, and each person's usual portion (F1-F5, F9).
- Contract version 0.1.0: meal slots, the week start, usual portions, and a week of meals: recipes, leftovers of a planned batch, and foods (F1, F2, F3, F4, F5), with events, a generated OpenAPI file, and in-memory and SQLite storage.
