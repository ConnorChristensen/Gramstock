# shopping/ui

The shopping list's screen (`@gramstock/shopping-ui`), after the [designs](../../../web/docs/README.md). A shell mounts `ShoppingView` inside a `ShoppingApiProvider`, which also gives it the catalog's API, for the foods' names.

| File | What it holds |
|---|---|
| `src/shopping-view.tsx` | The screen: the add box, "To buy" and "Ticked", and "Clear ticked" (G1, G4, G5) |
| `src/add-box.tsx` | The box for a food or anything else, with the foods it finds and an optional amount |
| `src/entry-dialog.tsx` | One entry opened: its amount or words, and removing it |
| `src/foods.ts`, `src/amount.ts` | A food's name in the person's pattern (B19), and reading a typed amount |
| `messages/` | English and Dutch |
