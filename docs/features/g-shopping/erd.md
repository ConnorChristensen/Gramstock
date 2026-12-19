# G. Shopping: data model

Part of the [Gramstock ERD](../../erd.md). Requirements: [prd.md](prd.md). Module: **shopping**.

## Design notes
- **The list is plain entries.** "Add from plan" (G2) and "add keep-stocked" (G3) compute what's missing at the moment the user taps them and write ordinary entries. The list doesn't update itself afterwards, so what's in the shopping trolley doesn't change behind the user's back.
- **Shopping needs only the catalog.** With the planner, recipes and stock installed it can add from the plan and from keep-stocked rules; without them it's a shared list of foods and free text.
- **Putting away** (G5) calls stock's `add_package` for each checked entry with a product, using its package size and default date. Entries for a category or free text are scanned in instead.
- **Live sharing** (G1) is the host's live stream that every screen uses ([J8](../../erd.md#live-updates-to-the-ui-j8)), driven by `shopping.entry.changed`; no extra data. Ticking is an action, so two people ticking the same entry both succeed (the first tick's time and person are kept); editing an entry's amount is checked like any edit (rule 6.13).

```mermaid
erDiagram
  catalog_food |o..o{ shopping_entry : "buys"
  identity_person |o..o{ shopping_entry : "added / ticked by"
  stock_package |o..o| shopping_entry : "put away as"
```

## Tables

### shopping_entry
| Field | Type | Notes |
|---|---|---|
| id | id | |
| household_id | ref → identity.household | |
| food_id | ref → catalog.food, null | a product or category ("Chocolate, any") |
| free_text | text, null | G4; exactly one of `food_id` and `free_text` is set |
| amount | decimal, null | in the food's measure |
| packages | int, null | how many packages that is ("1 × 1 L"), when known |
| origin | enum(manual, plan, keep_stocked) | |
| added_by | ref → identity.person, null | |
| checked_at | timestamp, null | |
| checked_by | ref → identity.person, null | |
| put_away_at | timestamp, null | moved into stock (G5); hidden from the list after this |

## Computed, not stored
- **Missing for the plan** (G2): needs of the chosen days' entries, expanded through recipes, minus stock's `available`, per food. Not-stocked foods (B9a) and ingredients without an amount (E1c) are skipped. Category needs stay generic, with the products the household has bought most often suggested (from stock's history).
- **Below minimum** (G3): stock's `below_minimum`.

## Later
- G6 (group by store area): a `shopping_area` table and an area per food, inherited down the tree (B6) with setting key `shopping.area`.

## Events
- `shopping.entry.changed`: other phones refresh.
