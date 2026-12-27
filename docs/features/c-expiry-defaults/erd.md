# C. Expiry defaults and dates: data model

Part of the [Gramstock ERD](../../erd.md). Requirements: [prd.md](prd.md). Module: **stock**.

## Design notes
- **Settings are a category's and pass down** to every product inside (C1, C2): nothing is stored for a product. Stock refuses a setting for a product (`not_a_category`). One pure function in stock's contract works out what a product gets from the categories above it, so stock and the food form work it out the same way.
- **Typed printed dates (C6) are read by one function in `shared/`** (`parsePrintedDate`), so the web app, a phone client and any other client read them the same way; stock's API takes the resulting date, never the typed text. The order of day, month and year of a full date is the household's setting `printed_date_order` (`dmy`, the default, or `mdy`), passed in by the caller, not taken from the locale; month and year alone are always month, then year. Without separators the length decides: 4 digits are month and year, 6 are day, month and a 2-digit year, 8 are day, month and a 4-digit year. Month and a 4-digit year need a separator (`03/2026`), because `032026` is a full date in some locales. A 2-digit year is 20yy. Anything else is refused with a code.
- A package's date is **worked out when something happens to it** (scanned in, opened, frozen, thawed) and stored on the package ([D](../d-stock/erd.md)). Changing a default later doesn't move dates already on packages.

```mermaid
erDiagram
  catalog_food ||..o| stock_food_shelf_life : "settings of"
  identity_household ||..|| stock_household_settings : "settings of"
```

## Tables

### stock_food_shelf_life
The household's shelf-life settings for one category (C2, C5). Every field except the key may be unset.
| Field | Type | Notes |
|---|---|---|
| food_id | ref → catalog.food | a category; primary key |
| date_type | enum(best_before, use_by, none), null | C1; `none` = doesn't expire |
| sealed_days, opened_days, frozen_days, thawed_days | int, null | |
| usually_frozen | bool, null | |

### stock_household_settings
| Field | Type | Notes |
|---|---|---|
| id | int | always 1: the instance's one household has one row |
| reminder_time | text, null | local time for the daily expiry reminder (D14), e.g. `08:00` |
| printed_date_order | enum(dmy, mdy) | C6; the order a full printed date is typed in; default `dmy` |

## Working out a default
For a product and a storage state (sealed, opened, frozen, thawed):
1. Take every category above the product, at any depth, and which is inside which (catalog). A deleted category sets nothing, but what is above it still reaches through (B18).
2. For each, read what its `stock_food_shelf_life` sets.
3. For each value on its own, leave out a category's value if a category inside it, on the way down to the product, sets that value too. Of what is left take the strictest: **date type** `use_by` over `best_before` over `none`, **days** the shortest, **usually frozen** false over true. Each value comes out with the category it is from, for the food form (C8).
4. Where no category sets one: the date type is best before, it isn't usually frozen, and the days are unset. Unset days mean the date must be typed for a sealed or frozen package, and opening, freezing or thawing leaves it as it is.

## Later
C9 (learn from use) needs no new table: it reads the scan-in history in `stock_movement` ([D](../d-stock/erd.md)), comparing typed dates with defaults.
