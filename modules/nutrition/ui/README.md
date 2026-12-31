# nutrition/ui

The nutrition screens (`@gramstock/nutrition-ui`): cards that a shell puts on its personal settings and on a recipe's and a template's page, after the [designs](../../../web/docs/README.md). A shell mounts them inside a `NutritionApiProvider`.

| File | What it holds |
|---|---|
| `src/nutrition-card.tsx` | "Nutrition and targets": the switch that turns nutrition on for you (A4) |
| `src/energy-unit-card.tsx` | "Energy unit": kcal or kJ (L5); left out while nutrition is off |
| `src/recipe-card.tsx` | "Nutrition" of a recipe, per 100 g (E4); nothing while nutrition is off |
| `src/template-card.tsx` | "Nutrition" of a template's bowl, at the page's multiplier (E12) |
| `src/figures-card.tsx`, `src/food-names.ts` | What the two share: the rows, the folds and the foods' names |
| `src/macro-chart.tsx` | The two cards' pie chart: each macro's share of the energy (E4) |
| `src/settings-field.tsx` | What the two settings cards share. Each watches its own field, so a save by one is no conflict for the other |
| `messages/` | English and Dutch |

The nutrition boxes of the food form are part of the form, in [catalog/ui](../../catalog/ui/README.md).
