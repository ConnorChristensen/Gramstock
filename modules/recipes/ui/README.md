# recipes/ui

The recipe screens (`@gramstock/recipes-ui`): the list, a recipe's page and the editor, after the [designs](../../../web/docs/README.md). A shell mounts them inside a `RecipesApiProvider`, which gives them typed clients of the recipes and catalog APIs.

| File | What it holds |
|---|---|
| `src/recipe-list.tsx` | Every recipe with its finished weight, searched by recipe or ingredient; with stock, what each is missing and a "Cookable now" filter |
| `src/recipe-page.tsx` | Ingredients in step order, the steps beside them, and "Make about" (E7), which asks the module to scale; with stock, what there is of each ingredient (E8); an ingredient opens a panel beside the recipe (E1), with what the shell's `food` and `stock` props give for it in two tabs |
| `src/recipe-editor.tsx` | The editor: saved whole, with a category made in place just before (B16), moving by buttons and by dragging, delete |
| `src/editor-model.ts` | What is typed and what can be done to it, as pure functions |
| `src/food-picker.tsx` | The box that chooses an ingredient's food |
| `src/recipe-of-food-link.tsx` | "Open the recipe", which a shell puts on a dish's food form, since the catalog knows nothing of recipes |
| `messages/` | English and Dutch |

- **Dragging is the browser's own drag and drop,** so it needs no dependency. It is offered on wide screens only; the buttons do the same everywhere.
- **The food picker is not shared** with the catalog's and stock's screens, which a module can't import. Theirs are a card, a side panel and a list, each tied to its own words, so moving one to `ui/` would have meant rewriting screens that work.
