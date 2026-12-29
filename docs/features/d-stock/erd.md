# D. Stock: data model

Part of the [Gramstock ERD](../../erd.md). Requirements: [prd.md](prd.md). Module: **stock**.

## Design notes
- **Packages are the facts; totals are computed.** A product's stock is the sum of its live packages' `remaining` (D4). A category's stock is the sum over its products, each counted once. Nothing stores a total.
- **Every change is a movement.** Adding, deducting, opening, freezing, thawing, correcting by hand (D18), following a corrected package size and removing a package each write a `stock_movement`. Movements give the history and drift report (D15) and let a cook's deductions be listed and undone. A package's current fields are the latest state; movements are the log.
- **"Probably empty" is derived:** a package with `remaining = 0` and no `removed_at` (D10). Not stored.
- **Stock knows nothing about nutrition or recipes.** A cook's deductions and leftovers refer to `recipes.cook` by ID only. Leftovers are a package of the recipe's output product (a catalog product with `prepared = true`), so they behave like any other package.
- **A cook is known only by its ID.** Its deductions, openings and leftovers carry it, and nothing else records that stock applied it: a cook is applied once because its movements and shortfalls are there, and asking again with other amounts is refused.
- **Deducting** (D7) draws in the order below, over every product of a category, never from a probably-empty package, and nothing for a food never stocked. A package counts once however many of the cook's foods could use it: stock shares them out with the rule "cookable now" uses ([E](../e-recipes-and-nutrition/erd.md#computed-by-recipes-with-stock-no-tables)), so a batch called cookable is never short. A sealed package left with some in it is opened (D5); one emptied stays sealed.
- **Optional amounts are asked apart** in the dry run: every required amount has its share of the packages first, and what stock can't cover of an optional one is no shortfall ([decision](../../decisions/recipes.md#2026-12-24-optional-ingredients-are-deducted-and-a-missing-one-is-no-shortfall)).
- **The dry run is what gets applied.** Applying takes the amounts per package as the person left them, with each package's `updated_at` from the dry run. It is refused whole if a package changed or was removed since, or holds less than asked, and the screen plans again. Shortfalls are the dry run's: changing what is taken doesn't change them.
- **Across g and ml.** A package is stored and deducted in its product's measure. A category measured the other way counts it, and draws from it, through the product's density (B8, [B](../b-foods/erd.md)); without one it is left out and named. Sharing what is in stock between foods (`shareOut` in `shared/`) works in each source's own unit with a rate per food and source, so a package is never counted twice; a need that leaves less than a thousandth of a package's unit uncovered is covered.
- **Packages past their date are a last resort** (D7a). For deductions they come after every other package of the food, frozen ones included; sharing packages out between foods uses them only where no sharing of the others covers the batch. The dry run marks each one it would need. The answers go back with the plan: one answered "don't use" is left out and the plan made again without it. Applying is refused (`package_past_date`) while a past-date package it draws from has no yes. Answers aren't stored; the movements show what was taken.
- **Draw order** (D7, D8, D10) is a rule, not data: a probably-empty package first, then opened ones, then the soonest date, frozen last; no date after a date, and the oldest package settles a tie. A scan-out removes the first package in this order; deductions use it too, but with packages past their date after all the others (D7a). For a category, the same order across every package of every product inside it. The reasoning is in [decisions/stock.md](../../decisions/stock.md).
- **Actions are repeat-safe through the movement ID.** Open, freeze, thaw, the two corrections, tap out and scan out carry a movement ID the caller chose; the same action with the same ID again changes nothing, and the ID used for anything else is refused. Adding packages is repeat-safe through the package IDs.
- **A package's date never carries its type.** Whether a passed date means overdue or expired is read from the product's date type when listed (D14), so changing a food's date type changes how its packages are listed. The expiry list leaves out packages with no date, packages that are probably empty, and foods that don't expire.
- **Every product has a date type** (C1), so every package's date means something; the date is the typed one, else what the product's shelf life gives the package's state ([decisions/stock.md](../../decisions/stock.md)).
- **"Today" is the household's day,** built from the request context's time zone, for new dates (today + shelf life) and for the expiry list.
- **A frozen package can be opened** (frozen fruit for a smoothie): it stays frozen and keeps its frozen date. A state with no shelf life set leaves the date as it is ([decisions/stock.md](../../decisions/stock.md)). Freezing a package again clears `thawed_at`, so a frozen package has `frozen_at` and no `thawed_at`.

```mermaid
erDiagram
  catalog_product ||..o{ stock_package : "packaged as"
  stock_package ||--o{ stock_movement : "log"
  recipes_cook |o..o{ stock_movement : "deducts"
  recipes_cook |o..o{ stock_package : "leftovers"
  catalog_food ||..o{ stock_shortfall : "short of"
  recipes_cook |o..o{ stock_shortfall : "caused"
  identity_person |o..o{ stock_movement : "by"
```

## Tables

### stock_package
| Field | Type | Notes |
|---|---|---|
| id | id | |
| product_id | ref → catalog.food | must be a product |
| size | decimal | what the package holds when full, in the product's measure: the product's package size (the amount given, for a loose product) when added, again when its amount is corrected, and, while sealed and full, when that size is corrected (D18) |
| remaining | decimal | ≥ 0; never negative (D11) |
| opened_at | timestamp, null | null = sealed |
| frozen | bool | |
| frozen_at | timestamp, null | |
| thawed_at | timestamp, null | |
| date | date, null | the best-before or use-by date; which one comes from the product's date type (C1). Null exactly when the date type is `none`; any other null is refused |
| date_origin | enum(default, printed) | C6: printed = typed from the package |
| added_via | enum(scan, manual, shopping, cook) | `cook` exactly when `cook_id` is set |
| cook_id | ref → recipes.cook, null | set for leftovers (D12) |
| removed_at | timestamp, null | scanned or tapped out (D8), or taken back (D16) |
| removed_as | enum(used_up, binned), null | D9; null for a package taken back (D16), which was never used |

Opening, freezing and thawing set `date` from the shelf-life defaults (D5, D6); a package with no date keeps none. If a food's date type later changes to or from `none`, existing packages keep what they have, and dated packages of a food now `none` are listed so the household can clear them. Opening takes the earlier of the current date and today + opened shelf life.

### stock_movement
| Field | Type | Notes |
|---|---|---|
| id | id | |
| package_id | id → stock_package | |
| kind | enum(add, deduct, open, freeze, thaw, set_amount, set_size, set_date, remove, undo) | `undo` reverses one earlier movement: a deduction of an undone cook, or the `add` of a package taken back (D16); `set_size` follows a corrected package size, names no person and doesn't stop the package being taken back |
| reverses_id | id → stock_movement, null | for `undo`: the movement it reverses |
| amount | decimal, null | for `deduct`: amount taken; for `remove`: amount still on the package when removed (the drift corrected, D15); for `set_amount`: the amount it had before; for `set_size`: the size it had before |
| cook_id | ref → recipes.cook, null | the cook that deducted, opened or added, or that undid it |
| person_id | ref → identity.person, null | who did it |
| occurred_at | timestamp | |
| previous_date | date, null | for `set_date`, `open`, `freeze`, `thaw`; supports C9 |
| previous_date_origin | enum(default, printed), null | with `previous_date`, so undoing a cook's opening restores both |

### stock_subscription
How far stock has got in another module's events ([ERD section 12](../../erd.md#events-saved-with-the-change-fetched-by-the-receiver)): the catalog's, for corrected package sizes (D18).

| Field | Type | Notes |
|---|---|---|
| source_module | text | the key |
| last_event_id | id | the last event handled |

### stock_shortfall
D11: a deduction needed more than was in stock.
| Field | Type | Notes |
|---|---|---|
| id | id | |
| food_id | ref → catalog.food | the product or category asked for |
| amount | decimal | how much was missing |
| cook_id | ref → recipes.cook, null | |
| occurred_at | timestamp | |
| resolved_at | timestamp, null | set when packages of the food, or of a product inside the category, are added, when the cook is undone, or when the user dismisses it (not built); while unresolved the food shows "check stock" |

### stock_unknown_scan
D16: an unknown barcode scanned in, so every device can show it among the last hour's scans. Packages scanned in are read from `stock_movement` (`add`). A row whose barcode a product has by now is not shown.
| Field | Type | Notes |
|---|---|---|
| id | id | |
| barcode | text | |
| person_id | ref → identity.person, null | who scanned it |
| occurred_at | timestamp | rows older than an hour are no longer shown and may be deleted |

**Undoing an add** (D16) marks the package removed with no `removed_as` and writes an `undo` movement reversing its `add`. It is refused once the package has any other movement, so nothing done to it since is lost.

Keep-stocked rules (B9) are in [B](../b-foods/erd.md); shelf lives in [C](../c-expiry-defaults/erd.md).

## Interfaces stock provides to other modules
| Call | Used by | Notes |
|---|---|---|
| `in_stock_products(household, among)` | nutrition | products with a live, non-empty package (B5, F3) |
| `live_cooks(household, among)` | the host's day-end workflow | cooks with a live, non-empty package of leftovers (E4) |
| `available(household, food) → amount, packages` or `not_stocked` | recipes, planner, shopping | category = all products inside it, each counted once; `not_stocked` (B9a) means always available, never deducted or bought. Also returns the probably-empty count (D10), the products left out of a category total because they are measured the other way and have no density (B ERD), and what each product holds of the amount, frozen apart, also in the product's own measure |
| `available_many(household, foods)` | recipes | `available` for several foods, read at one moment, so a recipe list is one call (E8). It can leave out expired packages (E8), all those past their date, or named ones (D7a) |
| `available_on(household, foods, date)` | recipes | the same, with every package behind it: amount, date, frozen, and whether its date has passed today and by that day, in the order a cook takes them today: the meals before that day eat what goes off first. Filling a meal from a template needs it (F14) |
| `plan_deductions(household, [(food, amount, optional)]) → per food: packages and amounts, shortfall` | recipes | a dry run for the cook confirm step (F8); a food named twice is added up. Packages the person won't use can be left out (D7a) |
| `apply_deductions(household, cook_id, [(package, amount, updated_at)], [(food, short)])` | recipes | writes movements and shortfalls, all or nothing; a second call with the same `cook_id` changes nothing |
| `check_undo_cook(household, cook_id)` | recipes | the reason undo would be refused, or nothing |
| `undo_cook(household, cook_id)` | recipes | see below; refuses with a reason if undo isn't allowed |
| `add_package(…)` | recipes (leftovers, with the `cook_id`), shopping (put away, G5) | |
| `shortfalls(household)` | the stock view (D11) | the unresolved ones |
| `below_minimum(household)` | shopping | keep-stocked foods under their rule (G3) |


## Undoing a cook (F8a)
A cook can be undone **only while none of the packages it drew from has been removed and its leftovers package is untouched** (nothing deducted from it, not opened, frozen, thawed or removed; a later cook's deduction that has been undone doesn't count). Otherwise undo is refused with the reason ("can't undo: Milk 1 L has been scanned out").
- Each of the cook's deductions gets an `undo` movement that puts the amount back on its package; a package the cook opened (D7) is sealed again, with the date it had. While another cook's deduction stands on it, it stays open until that one is undone too; a date set by freezing or thawing since stays. Its shortfalls are marked resolved, and the leftovers package is removed, neither used up nor binned. Nothing is deleted, so the history shows the cook and its undo. Where the amount was typed by hand after the deduction (D18), nothing is added back and the package stays open: what was typed is what is there.
- It runs as the host's **undo-cook workflow**: repeat-safe, keyed by the cook's ID.
- Undo depends on the packages still being there, not on how long events are kept: events only say *that* something changed (section 12 of the overview), while `stock_movement` is the permanent record of *what* changed.

## Events
- `stock.package.changed` (added, opened, frozen, drawn from, removed): nutrition drops cached ranges when a product enters or leaves stock.
- `stock.shortfall.recorded`, `stock.shortfall.resolved` (the subject is the food)

## Open questions
1. **Built but not confirmed by the product owner:**
   - Adding any package of a food resolves its shortfalls, however little, also a cook's leftovers of a dish that was short.
   - A shortfall can't be dismissed yet. Today, which will show them, has no design for the message.
   - After an undo, a package stays open while another cook drew from it, and keeps a date that freezing or thawing set.
