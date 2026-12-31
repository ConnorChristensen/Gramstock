# recipes/ui

The recipe screens (`@gramstock/recipes-ui`): the list, a recipe's page, the paste screen, the editor, the Convert page, a template's page and its editor, cook mode and Log a meal, after the [designs](../../../web/docs/README.md). A shell mounts them inside a `RecipesApiProvider`, which gives them typed clients of the recipes and catalog APIs.

| File | What it holds |
|---|---|
| `src/recipe-list.tsx` | Every recipe with its finished weight, and every template, searched by recipe or ingredient, a template by its groups and foods too, filtered by type; with stock, the foods or parts each is missing and a "Cookable now" filter |
| `src/recipe-page.tsx` | Ingredients in step order, the steps beside them, and the multiplier (E7), with the module asked to scale; with stock, what there is of each ingredient (E8); an ingredient opens its food (E1); for a pasted recipe, "Show original amounts" (E9a) |
| `src/new-recipe.tsx` | How to start a new recipe: paste it or type it, and before those what the shell adds (K7's “Import with AI”) |
| `src/imported.ts` | What the editor opens with when a recipe was read for it (K7); the shell hands it over, as this module doesn't know who read it |
| `src/import-page.tsx` | E9a: a name and two boxes pasted whole; what they would become is asked of the module shortly after typing stops |
| `src/paste-preview.tsx` | The recipe a paste would become, under the boxes, before it is imported |
| `src/recipe-cards.tsx` | The ingredients table, a pasted recipe's lines and the steps, shared by the recipe's page, the unconverted one and the preview |
| `src/unconverted.tsx` | E9a: the page of a pasted recipe that isn't converted: each line as pasted with its food, the steps with their lines, and the original to copy |
| `src/food-panel.tsx` | A food opened beside the page, or over it on a phone, with what the shell's `food` and `stock` props give for it in two tabs |
| `src/log-meal.tsx`, `src/log-recipe.tsx`, `src/log-form.tsx`, `src/log-name.tsx`, `src/log-parts.tsx` | F15, F8: Log a meal, for a recipe, a template or any name: what it was, the day (today or one of the six before) and the meal, and saving. The plan comes from the shell, as the planner is another module |
| `src/log-foods.tsx`, `src/log-side.tsx`, `src/amount-box.tsx` | What comes out of stock and "Anything else?"; how much was made, who ate and the leftovers |
| `src/log-model.ts`, `src/cook-model.ts` | What is sent as used, why it can't be saved yet, and the sums |
| `src/convert.tsx`, `src/convert-model.ts` | E9c: the Convert page, and what it works out from a typed amount: a warning, or the food’s density |
| `src/cook-mode.tsx`, `src/cook-ticks.ts` | E11: gathering and the steps, with ticks the browser tab keeps over a reload; it writes nothing |
| `src/timer-panel.tsx`, `src/cook-timers.ts` | E11: the steps’ timers as they run, beside the steps or in a sheet; the browser tab keeps them |
| `src/timer-fields.tsx` | E1: a step’s timers in the editor |
| `src/past-dates.tsx`, `src/date-answers.ts` | E8a, D7a: the warning about food past its date, and the question before cooking, with answers the browser tab keeps until the cook is saved, stopped or cancelled |
| `src/ingredient-notes.ts` | What is said under an ingredient, on the page and in cook mode |
| `src/undo-cook.tsx`, `src/last-cooked.ts` | When a recipe was last cooked, with undo or why it can't be (F8a) |
| `src/recipe-editor.tsx` | The editor: saved whole, with a category made in place just before (B16), moving by buttons and by dragging, delete. Filled in by AI (K7), it says so, marks new categories and saves the originals with the recipe. For a pasted recipe, each original line, what is still unfinished, and the likely foods first (E9a) |
| `src/editor-model.ts` | What is typed and what can be done to it, as pure functions |
| `src/template-page.tsx` | E12: a template to read: each group with the foods in the house for it, and the steps, at a multiplier |
| `src/multiplier.tsx`, `src/times.ts` | The multiplier on a recipe's and a template's page (E7, E12): the control, and reading and stepping what is typed |
| `src/template-editor.tsx`, `src/group-row.tsx`, `src/group-search.tsx`, `src/part-counts.tsx`, `src/template-model.ts` | E12: a template's name and groups, saved whole: each group's counts, rows with their ticks and search; the state, the ticking and the checks in the model |
| `src/editor-parts.tsx` | What both editors share: the stale notice, the list of problems, the bar with Save and the delete confirmation |
| `src/type-field.tsx` | E1: the Type box of both editors |
| `src/food-picker.tsx` | The box that chooses a food, for an ingredient |
| `src/recipe-of-food-link.tsx` | "Open the recipe", which a shell puts on a dish's food form, since the catalog knows nothing of recipes |
| `messages/` | English and Dutch |

- **Dragging is the browser's own drag and drop,** so it needs no dependency. It is offered on wide screens only; the buttons do the same everywhere.
- **The food picker is not shared** with the catalog's and stock's screens, which a module can't import. Theirs are a card, a side panel and a list, each tied to its own words, so moving one to `ui/` would have meant rewriting screens that work.
