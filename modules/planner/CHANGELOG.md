# Changelog: planner

Versions follow semantic versioning; a breaking contract change is a new major version (ERD section 3).

## Unreleased
- Leftovers show how many grams of each batch are still free: its extra, less what other meals eat from it (`left_g` on a batch) (F5).
- Leftovers eaten from a batch take from its extra first, and a meal says how much later meals eat from it (`later_g`) (F4).
- Screens: "Make about" is a multiplier of the recipe with the grams it yields; the recipe and food are searchable selects, and only recipes with a finished weight are offered (F4).
- Screens: the week plan, adding and changing meals, "Add to plan" on a recipe, meal slot and week start settings, and each person's usual portion (F1-F5, F9).
- Contract version 0.1.0: meal slots, the week start, usual portions, and a week of meals: recipes, leftovers of a planned batch, and foods (F1, F2, F3, F4, F5), with events, a generated OpenAPI file, and in-memory and SQLite storage.
