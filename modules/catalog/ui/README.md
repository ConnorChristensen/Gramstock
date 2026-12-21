# catalog/ui

The food form ([B17](../../../docs/features/b-foods/prd.md)): one screen that creates a food with everything it needs, and edits it later. React components that the web shell mounts at `/foods/new` and `/foods/<id>` (ERD section 10, rule 6). They know nothing about the host's address: the shell gives them typed query utilities (`CatalogApiProvider`, `src/api.tsx`) made from the catalog and stock contracts, and the person's language as a prop.

| File | What it holds |
|---|---|
| `src/food-form.tsx` | **The form (B1, B3, B4, B16, B17, B15):** kind, name, measure, loose, brand, package size, barcodes with packages per scan, categories (chosen, or made in place by typing a name, with one line on what a category does), what the date means and shelf lives, "never kept in stock"; the look-alike check before a new food is saved |
| `src/food-form-model.ts` | What is typed, read into values, as pure functions with a code for each failure |
| `src/food-save.ts` | The writes of a save, in order: catalog's create or edit, categories and barcodes, then stock's shelf life and "not stocked"; only what changed in an edit |
| `src/errors.ts` | A refusal's code as a message. An exhaustive `switch` over the catalog's codes |
| `src/api.tsx` | The provider and hook that carry the API utilities; `stock` is null when stock is not installed |
| `src/messages.ts`, `messages/` | The messages (English and Dutch), typed down to their parameters |
| `tests/` | `food-form-model.test.ts` and `messages.test.ts` run with `bun test`; `food-form.vitest.tsx` runs with Vitest (`bun run test:web`) against an in-memory stand-in for the APIs |

How it behaves, and why:
- **One screen, nothing only after saving.** Rarely needed boxes (shelf life in days, "never kept in stock") are folded in `<details>`, not moved to another step. The date meaning stays visible because a product can't take a package until it has one ([decision](../../../docs/decisions/stock.md)).
- **Several modules, no workflow.** The form chooses the food's ID once and sends one repeat-safe write per module. If one fails, it says so, notes that the food itself is saved, and saving again resends them all without adding anything twice (the version-checked writes carry the version the previous try returned). See [decision](../../../docs/decisions/foods.md).
- **Stock is optional.** Without the stock API the dates and "not stocked" are left out.
- **A packaged product needs a package size** here, because stock refuses to add a package without one; the catalog itself allows none. A loose product has no brand, size or packages per scan (B4).
- **The measure is fixed once saved** (B14 is not built), shown as text on an edit.
- **A new name is checked against the foods that exist** (`findDuplicates`, B15) after a pause in typing; matches are listed with links, and saving needs "This food is different". A failed check does not stop saving.

Not built yet: nutrition, density, named portions, keep-stocked, pre-filling from Open Food Facts or USDA (the camera and lookups come later), the food tree and archiving from the screen.
