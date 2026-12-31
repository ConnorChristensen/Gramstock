# Changelog: nutrition

Versions follow semantic versioning; a breaking contract change is a new major version (ERD section 3).

## Unreleased
- Screens: a recipe’s and a template’s nutrition card have a pie chart of each macro’s share of the energy (E4).
- Contract version 0.17.0: default values on a category (B5b). `setFoodValues` takes a category; `getFoodDefaults` answers what a food gets from the categories above it; products count with them everywhere, `listGaps` included. A category's basis has `on_defaults` and `all_on_its_defaults`, and a range's source can be `default`. The catalog port needs `ancestors`.
- Contract version 0.16.0: `prepareCook` takes what was `used` and how much it made, and a batch's values come from that; the recipe's don't change (E4, F8).
- Contract version 0.15.0, breaking: fruit and vegetables are the foods in the household's two special categories (I3, B20). `getFoodGroup`, `setFoodGroup`, `clearFoodGroup` and `nutrition.food_group.changed` are gone, as are `guessed` on flags and cooked values and `unconfirmed` on `listGaps`. The catalog port no longer needs `ancestors`, `inheritanceChoices` or `externalRefs`. Migrations drop the answers.
- Contract version 0.14.0, breaking: correcting a past day (F10a). `correctSnapshot` takes the meals added or changed, each with what it serves, those removed and whose skips changed; an added meal is valued then and kept as `added_later`. Portions carry `plate_weighed`, and a week of `totals` has `plates_weighed` (F11). Storage gains `deleteSnapshotDish`, and the SQLite adapter a migration.
- A food's value carries `per_measure`, what it is per 100 of when that isn't the food's measure, and is converted on each read (B3, B8a). New column, with a migration.
- Contract version 0.13.0, breaking: a category's range leaves no product out for want of a density (`no_density` is gone); with none set it counts at 1 g/ml ± 15 %, and `assumed_density` names those products.
- Contract version 0.12.0: past days (F10): `startSaving`, `daysToSave`, `snapshot` and `correctSnapshot`, called in process by the host, event `nutrition.day.changed`, and `listCooks`. `totals` takes `past`, the days to read as they were saved, and answers `not_saved` and `names` too. Storage gains the saved days and `listCooks`, and the SQLite adapter a migration.
- Contract version 0.11.0: grams of fruit and vegetables through categories, recipes and cooked batches, and the week's flags against each limit and minimum (F7). A week of `totals` has `flags` and `skipped_days`, and its `per_day` leaves out days with a skipped meal and is null when none is left. A day has `fruit_veg`, and `CookNutrition` it and `guessed`.
- Contract version 0.10.0: food groups (I3): `getFoodGroup`, `setFoodGroup`, `clearFoodGroup`, event `nutrition.food_group.changed`, and `listGaps` lists the unconfirmed guesses. The catalog port also needs `ancestors`, `inheritanceChoices` and `externalRefs`; storage gains the answers.
- Contract version 0.9.0: limits and minima (salt, saturated fat, total fat, fibre, fruit and vegetables, sugars) beside the targets, in `getTargets` and `setTargets` (I1, I2). Turning nutrition on fills in WHO's; `fillGuidelines`, called by the host at start, does so for people who already had it on. A target row is about a nutrient or a food group, with a unit and an origin; the SQLite table is rebuilt.
- Screens: the fold "Limits, from the WHO guideline" in the settings card.
- Contract version 0.8.0: `prepareCook`, `saveCook` and `removeCook`, called in process by the cook workflow: a batch keeps the values it was cooked with (E4, D12). A meal of a cook with saved values is valued from them. Event `nutrition.cook_values.changed`; storage gains the cook's rows.
- A template's bowl counts every food in the house for a part with no maximum (E12).
- A template's bowl reads a part's rows and ticks, as recipes 0.19.0 stores them (E12).
- A template's bowl counts the foods in the house up to each part's maximum, and any other the part allows for what is short of its minimum (E12).
- Contract version 0.7.0: meal shares and skipped meals (F2a, F3a). A day of `autoPortions` and of `totals` takes `skipped_share`, which lowers every target; a meal to size takes its `share` of the day. A day of `totals` takes `skipped_meals`, and a week says how many there were.
- Screens: a template's nutrition card says its figures are of the bowl before it is adjusted to each person (E12, F14).
- Contract version 0.6.0: `autoPortions`, called in process by the planner: the portions that balance each person's day toward their targets (F3). `Served` gains `lines`, a bowl not yet saved.
- Screens: the personal settings' "Nutrition and targets" card has the four targets and "How close counts", saved with the switch by one Save (I1). `NutritionApi` takes identity too.
- Contract version 0.5.0: `getTargets` and `setTargets`, a person's targets for kcal, protein, carbs and fat and their two percentages (I1). Storage gains `listTargets` and `putTarget`, and settings the percentages.
- `totals`, called in process by the planner: days and weeks against targets (F6, F6a, F11).
- Screens: a "Nutrition" card on a recipe's and a template's page (E1a, E4, E6, E12).
- Contract version 0.4.0: `getRecipeNutrition`, a recipe's figures per 100 g of finished dish (E1a, E4, E6), and `getTemplateNutrition`, one bowl of a template as a range (E12). A dish now has its recipe's figures, in `getFoodNutrition` too. `createNutrition` takes `recipes`, a port that may be null.
- Contract version 0.3.0: `getFoodNutrition`, the figures of any food per 100 g or ml; a category's are a range over the products inside it (B5, B5a). The catalog port also needs `descendants` and `densities`, and `createNutrition` takes `stock`, a port that may be null.
- Contract version 0.2.0: `listGaps`, the products that lack a value (B11). The catalog port also needs `listFoods`.
- Screens: the "Nutrition and targets" switch and the "Energy unit" card of the personal settings (A4, L5), and the food form's nutrition boxes (B3).
- Contract version 0.1.0: nutrition on or off per person and their energy unit, and a product's values per 100 g or ml (A4, B3, L5), with events, a generated OpenAPI file and in-memory and SQLite storage.
