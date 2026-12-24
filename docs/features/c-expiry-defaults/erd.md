# C. Expiry defaults and dates: data model

Part of the [Gramstock ERD](../../erd.md). Requirements: [prd.md](prd.md). Module: **stock**.

## Design notes
- **Two layers of shelf-life data.** A built-in, instance-wide **reference table** derived from USDA FoodKeeper (C3), with group defaults for foods that match nothing (C7); and the household's **per-food settings**, which point at a reference entry and/or override it (C5).
- **Ranges are kept as ranges.** The reference table stores FoodKeeper's min and max days. The household's caution (C4) picks the short end, the middle or the long end when a date is worked out, so changing caution changes every non-overridden default at once.
- **Per-food settings inherit** down the food tree (B6), using `catalog_inheritance_choice` with key `stock.shelf_life` for ties.
- **The reference table ships as data**, built in the repo's `data/` folder and loaded on install or upgrade. Its `dataset_version` lets an upgrade say what changed.
- **Pantry vs fridge:** FoodKeeper often gives both a pantry and a fridge time, but Gramstock only knows frozen or not. The table's `sealed_*` uses the storage FoodKeeper lists as **normal** for that food, and `opened_*` uses its after-opening time. Households that store a food differently override it (C5). Check this mapping against the real FoodKeeper fields when the data is built.
- **Typed printed dates (C6) are read by one function in `shared/`** (`parsePrintedDate`), so the web app, a phone client and any other client read them the same way; stock's API takes the resulting date, never the typed text. The order of day, month and year of a full date is the household's setting `printed_date_order` (`dmy`, the default, or `mdy`), passed in by the caller, not taken from the locale; month and year alone are always month, then year. Without separators the length decides: 4 digits are month and year, 6 are day, month and a 2-digit year, 8 are day, month and a 4-digit year. Month and a 4-digit year need a separator (`03/2026`), because `032026` is a full date in some locales. A 2-digit year is 20yy. Anything else is refused with a code.
- A package's date is **worked out when something happens to it** (scanned in, opened, frozen, thawed) and stored on the package ([D](../d-stock/erd.md)). Changing a default later doesn't move dates already on packages.

```mermaid
erDiagram
  stock_shelf_life_reference ||--o{ stock_shelf_life_match : "matched by"
  stock_shelf_life_reference |o--o{ stock_food_shelf_life : "used by"
  catalog_food ||..o| stock_food_shelf_life : "settings of"
  identity_household ||..|| stock_household_settings : "settings of"
```

## Tables

### stock_shelf_life_reference
Built-in, instance-wide, read-only for households.
| Field | Type | Notes |
|---|---|---|
| id | id | |
| code | text | stable, e.g. `yogurt`, `chicken_raw`; the name shown is translated in message files (L8) |
| is_group_default | bool | C7: a broad group ("dairy", "fresh meat", "dry goods") |
| date_type | enum(best_before, use_by, none) | C1; `none` = doesn't expire, e.g. FoodKeeper's "indefinitely" entries |
| sealed_min_days, sealed_max_days | int, null | |
| opened_min_days, opened_max_days | int, null | |
| frozen_min_days, frozen_max_days | int, null | |
| thawed_min_days, thawed_max_days | int, null | |
| usually_frozen | bool | |
| source | text | e.g. `foodkeeper:<id>` or `gramstock` for group defaults |
| dataset_version | text | |

### stock_shelf_life_match
Built-in rules for matching a food to a reference entry (C3).
| Field | Type | Notes |
|---|---|---|
| id | id | |
| reference_id | id → stock_shelf_life_reference | |
| kind | enum(off_category, name_keyword) | Open Food Facts category tag or a word in the food's name |
| value | text | |
| language | text, null | for `name_keyword`: the language of the keyword; null for Open Food Facts category codes, which are language-neutral and tried first (L10) |
| priority | int | higher wins when several rules match |

### stock_food_shelf_life
The household's shelf-life settings for one food (product or category). Every field except the keys may be unset, which means "inherit".
| Field | Type | Notes |
|---|---|---|
| food_id | ref → catalog.food | primary key |
| reference_id | id → stock_shelf_life_reference, null | the matched or chosen entry |
| date_type | enum(best_before, use_by, none), null | overrides the reference |
| sealed_days, opened_days, frozen_days, thawed_days | int, null | household overrides (C5); win over the reference and over caution |
| usually_frozen | bool, null | |
| origin | enum(foodkeeper, group_default, household) | shown to the user (C8) |
| confirmed | bool | false for an automatic match or rough default until the user confirms (C3, C7) |

### stock_household_settings
| Field | Type | Notes |
|---|---|---|
| id | int | always 1: the instance's one household has one row |
| caution | enum(cautious, typical, relaxed) | C4; default `typical` |
| reminder_time | text, null | local time for the daily expiry reminder (D14), e.g. `08:00` |
| printed_date_order | enum(dmy, mdy) | C6; the order a full printed date is typed in; default `dmy` |

## Working out a default
For a food and a storage state (sealed, opened, frozen, thawed):
1. Resolve the food's `stock_food_shelf_life` down the tree (B6). A setting the nearest categories disagree on and nobody has picked has no value (B6), so the steps below treat it as unset.
2. If the state's `*_days` override is set, use it.
3. Otherwise take the reference entry's min/max for that state and apply caution: cautious = min, typical = the middle rounded down, relaxed = max.
4. Nothing found: the matched group default, marked "rough default". Until the reference table is built, nothing found means the date must be typed ([decisions/stock.md](../../decisions/stock.md)). A food with no date type can't get packages at all until it has one.

## Open questions
To settle when the shelf-life table is built, before its build script is written:
1. **How FoodKeeper's fields map to `stock_shelf_life_reference`.** Its field structure hasn't been checked. Download the dataset, read its fields and agree the mapping first, including pantry vs fridge (above).
2. **Which matching rules work** (`stock_shelf_life_match`). Judging Open Food Facts category codes and name keywords needs real products.
3. **Where the group defaults (C7) come from.** They need a named source, as all reference data does. Without one, ask the product owner.

Building the table also removes the interim `date_required` rule ([decision](../../decisions/stock.md#2026-12-21-until-the-shelf-life-table-exists-a-package-with-no-default-needs-a-typed-date)).

## Later
- C9 (learn from use) needs no new table: it reads the scan-in history in `stock_movement` ([D](../d-stock/erd.md)), comparing typed dates with defaults.
- C10 (contribute overrides back) exports household overrides in the reference-table format.
