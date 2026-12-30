# shopping

The household's one shopping list ([G](../../docs/features/g-shopping/prd.md)). It needs only the catalog; where stock is installed, a food that is never stocked is kept off the list (B9a).

| Folder | What it holds |
|---|---|
| `src/` | `@gramstock/shopping`: the rules, `createShopping({ storage, catalog, stock })`, and the HTTP router |
| `contract/` | `@gramstock/shopping-contract`: records, inputs, refusal codes, events, HTTP routes, the ports and the storage test suite |
| `adapters/memory/` | `@gramstock/shopping-memory`: the storage port kept in memory |
| `adapters/sqlite/` | `@gramstock/shopping-sqlite`: the storage port on SQLite through Drizzle, with its migrations |
| `ui/` | `@gramstock/shopping-ui`: the screen, at `/shopping` ([ui/README.md](ui/README.md)) |
| `tests/` | the module's tests |

## What it does so far
- **The list (G1, G4):** a product or category with an optional amount, or free text, added, changed and removed. It is in the order added.
- **Ticking (G5):** ticked and unticked. Ticking a ticked entry succeeds and keeps the first person and time. "Clear ticked" removes the ticked entries named.
- **Refused:** a deleted food, a food that is never stocked, an amount on free text, and an edit of something changed since it was read. A food deleted while on the list stays on it.
- **Events:** `shopping.entry.changed`, kept 30 days.

## Not built yet
Filling the list from the plan and from keep-stocked minimums (G2, G3), and putting ticked entries away into stock (G5). Store areas are later (G6).
