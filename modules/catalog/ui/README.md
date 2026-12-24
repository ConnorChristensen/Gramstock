# catalog/ui

The food form ([B17](../../../docs/features/b-foods/prd.md)): one screen that creates a food with everything it needs, and edits it later. React components that the web shell mounts at `/foods` (the tree), `/foods/new` and `/foods/<id>` (ERD section 10, rule 6). They know nothing about the host's address: the shell gives them typed query utilities (`CatalogApiProvider`, `src/api.tsx`) made from the catalog and stock contracts, and the person's language as a prop.

| File | What it holds |
|---|---|
| `src/food-form.tsx` | **The form (B1, B3, B4, B15, B17):** the food as one card: kind, name, measure, loose, brand, package size, barcodes with packages per scan, what the date means and shelf lives, "never kept in stock"; the look-alike check before a new food is saved; a floating Save button that saves the whole screen; on an existing food, Delete food with one confirmation, which archives it (B18); a new food can start with a barcode already in its first box (`initialBarcode`, from an unknown scan, D3) and with what Open Food Facts suggested (`lookup`: name, brand, size and measure filled in, and a note above the form saying so, or that the barcode is unknown or the source unreachable) |
| `src/food-from-barcode.tsx` | **A new food from an unknown barcode (D3):** asks the function it is given (`find`, the web app's call to the host's `/lookup/barcode`) what a source knows, then opens the form with the answer. The form always opens, whatever the answer: a slow or missing source never stops the household adding the food by hand. Once the product is saved with that barcode it calls `onBarcodeSaved` if given, which the web app uses to go back to the scan screen |
| `src/food-browser.tsx` | **Browsing the food list (B10):** a tree from the top level, categories opening to their members on demand, each food naming its categories and linking to its form |
| `src/food-tree.tsx` | **The family tree (B2, B10, B16):** the food's card in the middle with the categories above it and the foods inside it as more cards, joined by lines. A plus on top of a card adds a category above it, a plus under a category adds a food inside it; each new card starts empty and takes an existing food or the name of a new one, with one line on what a category does. A product's plus underneath is greyed out and says why |
| `src/product-names-settings.tsx` | **The "Product names" card (B19)** of the personal settings, with an example of the pattern as typed. The web app puts it on the settings page |
| `src/product-name.ts` | A food named as the person chose: a product by their pattern, a category by its name (B19) |
| `src/required-mark.tsx` | The * on a required box; a box with no star is optional, and nothing says "optional" |
| `src/food-graph.ts` | The tree's state as pure functions: cards, lines, the lines read from the server, and what a save has to write |
| `src/food-form-model.ts` | What is typed, read into values, as pure functions with a code for each failure |
| `src/food-save.ts` | The writes of a save, in order: the food, the foods made in place, renames, the lines, then barcodes, then stock's shelf life and "not stocked"; only what changed in an edit; and `changedSinceOpened`, whether the food, its barcodes or stock settings changed since the form opened (J8) |
| `src/errors.ts` | A refusal's code as a message. An exhaustive `switch` over the catalog's codes |
| `src/api.tsx` | The provider and hook that carry the API utilities; `stock` is null when stock is not installed |
| `src/messages.ts`, `messages/` | The messages (English and Dutch), typed down to their parameters |
| `tests/` | `food-form-model.test.ts` and `messages.test.ts` run with `bun test`; `*.vitest.tsx` run with Vitest (`bun run test:web`) against an in-memory stand-in for the APIs |

How it behaves, and why:
- **One screen, nothing only after saving.** Rarely needed boxes (shelf life in days, "never kept in stock") are folded in `<details>`, not moved to another step. The date meaning stays visible because a product can't take a package until it has one ([decision](../../../docs/decisions/stock.md)).
- **Several modules, no workflow.** The form chooses the food's ID once and sends one repeat-safe write per module. If one fails, it says so, notes that the food itself is saved, and saving again resends them all without adding anything twice (the version-checked writes carry the version the previous try returned). See [decision](../../../docs/decisions/foods.md).
- **Cards, not a separate screen (decided by the user).** A category above can be picked or made in place, and an existing one is fully editable there: renamed, and given categories of its own (a plus on every card above, to any depth). A card inside a category is an existing food, or a new category or product with a name (and a product's measure and size); other details of a new food are filled in by opening it. Only the food in the middle has both pluses; the cards above only grow upward and the cards inside only downward, so every card is on screen.
- **One save for the whole screen.** Nothing is sent until Save. Only the lines the form read are compared, so a category's other children and parents that were never shown are never touched. A card that is empty when Save is pressed is refused with a message on it (remove it or fill it). Switching the food to a product removes the cards inside it.
- **Stock is optional.** Without the stock API the dates and "not stocked" are left out.
- **A packaged product needs a package size** here, because stock refuses to add a package without one; the catalog itself allows none. A loose product has no brand, size or packages per scan (B4).
- **The measure is fixed once saved** (B14 is not built), shown as text on an edit.
- **A new name is checked against the foods that exist** (`findDuplicates`, B15) after a pause in typing; matches are listed with links, and saving needs "This food is different". A failed check does not stop saving.

- **A suggestion is confirmed, never saved by itself (D3).** Open Food Facts' data is typed in by volunteers, so the filled-in boxes are ordinary boxes the household checks and changes, and a name in another language than the household's is marked as such (L10). It is asked once per barcode on this screen. Category suggestions from the source's category codes ([later](../../../docs/decisions/stock.md)) and shelf lives from a source are not built; attaching the barcode to an existing food is on the [stock scan screen](../../stock/ui/README.md).

Not built yet: nutrition, density, named portions, keep-stocked and pre-filling from USDA. The tree shows the food's direct members only, and a card inside a category never shows that card's other members.
