# Changelog: recipes

Versions follow semantic versioning; a breaking contract change is a new major version (ERD section 3).

## Unreleased
- Contract version 0.22.0, breaking: a checked line has no `left_out`, and the recipe page no longer says that stock isn't all counted (B8a).
- Contract version 0.21.0, breaking: a template part's `max_count` is null for no maximum, in `BowlPartView` too; `min_count` and `max_count` can be left out of `createTemplate` and `updateTemplate`, as 0 and null (E12). Migrations keep every stored maximum. Screens: Min and Max can be left empty, a maximum is added and removed, and a new group has neither; a template's page words a part without a maximum.
- Contract version 0.20.0, breaking: `createRecipe`, `updateRecipe`, `createTemplate` and `updateTemplate` require a `type` (`main`, `side`, `snack` or `ingredient`), which recipes and templates carry, null where none was given (E1). A migration adds the columns. Screens: both editors have a Type box, and the list a Type column and filter (E8).
- Contract version 0.19.0, breaking: a template's parts are one kind, with a `name` and `rows` of categories, products and dishes, each with its own `amount_each` and, for a category that holds categories, the foods `ticked` in it; `kind`, `category_id`, `choices` and the part's `amount_each` are gone (E12). A view carries `moved_foods`, `BowlPartView` a `first_food_id`, and the refusals `not_in_category` and `nothing_ticked` are new. Storage gains `listTemplateRows`. Migrations carry stored parts over, each food a part allowed to a row; a part that had no name has none until it is saved. Screens: the template editor is made of groups, with one search for what goes in each, and says what is still to be put right as it is typed.
- Contract version 0.18.0, breaking: a template's part has a minimum and a maximum of foods in a bowl (`min_count`, `max_count`), in place of `pick_count` and `optional`, in `BowlPartView` too (E8, E12, F14). Migrations carry stored parts over: an optional part to 0 up to its number, another to exactly its number. The `too_few_choices` refusal carries `min_count`. Screens: the template editor has Min and Max, and says what a bowl then gets.
- Screens: the food picker lists a food of exactly the name typed first (B16).
- Contract version 0.17.0: the dates of `checkTemplateStock` and `fillTemplate` carry `date_origin`. Screens: a worked-out date says "estimated" on the template page, in the cook confirmation and in the question about food past its date (C11).
- Contract version 0.16.0, breaking: a new dish is given the "Leftovers" shelf life through the stock port's `setLeftoversShelfLife` (E5a), so a filled template no longer carries `dates_from`. The port's `effectiveShelfLife` answers with a product's pick, and a cook refuses no dish for its date type, so a leftover plan's `date_type` is never null. Screens: the cook confirmation no longer sends you to a dish's page to set one.
- Screens: a template's page lists a part of one food as one row, shaded as a heading is, and indents the foods of the other parts (E12).
- Screens: the recipe page says "Amount / in stock" in one column, as a template's page and the design do, in place of the "In stock" column (E8).
- Screens: the recipe page, cook mode's gather list and the paste preview list each food once, its amounts added up; steps keep their own (E1, E11).
- Screens: `RecipePage` and `TemplatePage` take a `nutrition` slot, another module's card under the steps, which can open a food beside the page.
- Screens: `RecipeEditor`'s `onSaved` says whether the saved recipe is still unconverted, so a shell can return to the planned meal it was opened from (E9a).
- Screens: "Show original amounts" on a converted recipe that was pasted shows each ingredient's pasted line (E9a).
- Screens: the error for stock that can't be counted links to the food, to set a density (E8, B8).
- "Cookable now", the plan's stock check and filling a template count stock converted by density (B8, E8, F9, F14).
- Contract version 0.15.0: a line of `checkStock` names the products in stock it leaves out for being measured the other way (`left_out`). Screens: the recipe page shows an error naming them (E8).
- Screens: "Convert" on an unconverted recipe opens the editor, which shows each pasted line, shades what still lacks a food or an amount, offers the likely foods first, fills in a stated metric amount and saves part way (E9a).
- Contract version 0.14.0, breaking: `updateRecipe` saves an unconverted recipe part by part, its pasted lines with or without a food and an amount, and marks it converted once every line has both (E9a). A view carries `stated`.
- Contract version 0.13.0, breaking: `readPasted` gives each step's text (`steps.texts`, in place of `count`) and the step each line goes in. Screens: the paste screen previews the recipe, drawn with the parts of the recipe's pages.
- Screens: `ImportPage` pastes a recipe (E9a). An unconverted recipe is marked in the list, and its page shows each line as pasted with its food, the steps, and the original to copy; it offers no cooking or editing.
- Contract version 0.12.0: `readPasted` and `importRecipe` (E9a), and the refusals `not_converted` and `paste_refused`. `planCook`, `checkCook` and `updateRecipe` refuse an unconverted recipe. The catalog port gains `listFoods`.
- Contract version 0.11.0, breaking: a stored recipe can come from pasted text (E9a). A recipe carries `original_ingredients`, `original_steps` and `unconverted`, a step and an ingredient their `original_text`, and an ingredient's `food_id` and `amount` can be null. A migration adds the columns and rebuilds `recipes_ingredient`.
- Screens: a template has a page to read, `TemplatePage`, opened from its name in the list: what the house has for each part, and the steps, at a multiplier (E12).
- Contract version 0.10.0: `checkTemplateStock`, `GET /recipes/templates/{id}/stock`, says what stock has today of each food a template may use, for a multiple of one person's bowl (E12).
- `cookableNow` no longer counts a deleted food towards a template's part, as planning a meal doesn't offer it (E8, E12).
- Contract version 0.9.0: a meal from a template (F14). `fillTemplate` fills one for a meal from what earlier meals leave; `prepareBowl`, `createBowl` and `archiveBowl` make and delete the meal's own recipe for the host's workflows. A recipe says which template it was made from (`from_template_id`, a new column with a migration) and is then left out of `listRecipes` and `cookableNow` and refused by `updateRecipe` and `archiveRecipe` (`recipe_of_meal`). A template says when it was `last_cooked_at` (E12).
- Screens: the recipe list says whether a template can be made and which parts are missing, finds one by its parts and foods, and counts it under "Cookable now" (E8, E12).
- Contract version 0.8.0: `cookableRecipes` is now `cookableNow`. `GET /recipes/cookable` gives recipes and templates apart, a template with the parts that can't be filled (E8, E12).
- Screens: a template editor (`TemplateEditor`); the recipe list shows templates with the recipes, marked, with "New template" (E12).
- Contract version 0.7.0: create, save, delete, read and list templates under `/recipes/templates`, with the event `recipes.template.changed` and refusals of their own (E12). The storage port and both adapters hold them, with a migration that adds three tables.
- Screens: cooking a planned meal asks who ate, and returns to the plan; cook mode carries the meal to the confirmation (F8).
- Contract version 0.6.0: a cook can name the planned meal it cooks and who ate (`meal`), with the refusal `meal_refused` (F8).
- Screens: the recipe page takes another module's button, such as "Add to plan".
- Contract version 0.5.0: `checkMeals` says which of a run of meals stock covers, each taking its share before the next (F9).
- Screens: a warning when a recipe relies on food past its date, and a question before cooking whether to use it (D7a, E8a).
- Contract version 0.4.0: `planCook` marks packages past their date and can leave packages out, a cook names those to use (`past_date_ok`), and expired packages don't make a recipe cookable (D7a, E8, E8a).
- Screens: cook mode (`CookMode`), started with "Start cooking" on a recipe's page (E11).
- Screens: the cook confirmation (`CookConfirmation`), "Cooked" and "Last cooked" with undo on a recipe's page, and a "Last cooked" column on the list (E2, F8, F8a).
- Contract version 0.3.0: plan, check and record a cook, mark it undone and say whether it can be (E2, E5, F8, F8a); recipes carry their last cook. The stock port grows to match, and `createRecipesRouter` takes the host's cook workflows for `POST /cooks` and the undo.
- Screens: an ingredient on a recipe's page opens its food and its stock beside the recipe, in two tabs (E1). `RecipePage` takes a `food` and an optional `stock` prop that draw them.
- Screens: a Stock column and a "Cookable now" filter on the list, and an In stock column on a recipe's page (E8).
- Contract version 0.2.0: `cookableRecipes` and `checkStock` say what can be cooked from stock, with an optional stock port (E5, E8, B9a).
- Screens in `ui/`: the recipe list with search by recipe or ingredient, a recipe's page with scaling, and the editor, with a category made in place, moving by buttons and by dragging, and delete (E1, E2, E3, E5, E5a, E7).
- Contract version 0.1.0: create, save, delete, read and list recipes, scale one to a target finished weight, and find the recipe of a dish (E1, E2, E3, E5, E7), with events, a generated OpenAPI file, and in-memory and SQLite storage.
