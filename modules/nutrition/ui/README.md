# nutrition/ui

The nutrition screens (`@gramstock/nutrition-ui`): cards that a shell puts on its personal settings, after the [designs](../../../web/docs/README.md). A shell mounts them inside a `NutritionApiProvider`.

| File | What it holds |
|---|---|
| `src/nutrition-card.tsx` | "Nutrition and targets": the switch that turns nutrition on for you (A4) |
| `src/energy-unit-card.tsx` | "Energy unit": kcal or kJ (L5); left out while nutrition is off |
| `src/settings-field.tsx` | What the two share. Each watches its own field, so a save by one is no conflict for the other |
| `messages/` | English and Dutch |

The nutrition boxes of the food form are part of the form, in [catalog/ui](../../catalog/ui/README.md).
