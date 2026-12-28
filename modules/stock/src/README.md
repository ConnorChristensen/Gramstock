# src/

Stock's rules, one file per concern. `stock.ts` has `createStock`, which implements the contract's `Stock` interface (`contract/src/api.ts`) from the pieces below.

| File | What it does |
|---|---|
| `stock-settings.ts` | shelf-life settings per food, the household's reminder time and printed date order |
| `shelf-life.ts` | resolves each setting down the food tree with the shared rule |
| `add-packages.ts` | adding and scanning in, working out the date, marking foods not stocked |
| `change-state.ts` | opening, freezing and thawing |
| `remove-packages.ts` | tapping out and scanning out |
| `availability.ts` | totals and `in_stock_products` |
| `cooking.ts` | a cook's dry run, deductions and undo |
| `shortfalls.ts` | resolving shortfalls |
| `expiry.ts` | the overdue, expired and expiring-soon list |
| `past-date.ts` | which packages are past their date, and what that date means |
| `read-packages.ts` | listing packages and movements |
| `order.ts` | the order packages are drawn in, and what counts as stock |
| `movements.ts` | building movements and recognising a repeated action |
| `catalog-access.ts` | stock's calls to the catalog, with its refusals turned into stock's codes |
| `amounts.ts`, `support.ts` | amounts in a food's unit; refusing, parsing, permissions, versions and the household's today |
