# C. Expiry defaults and dates: data model

Part of the [Gramstock ERD](../../erd.md). Requirements: [prd.md](prd.md). Module: **stock**.

## Design notes
- **A product picks one named shelf life** (C2), and nothing is inherited. Stock refuses a pick for a category (`not_a_product`).
- **A product's own values** (C2) are a `stock_shelf_life` row without a name that belongs to one product, so a date is worked out the same way for both. Naming it saves its values as an ordinary shelf life, which the product then picks. It is deleted once its product picks something else.
- **Suggesting a pick (C2a) is a query,** and nothing about it is stored. The catalog says which products are like a set of Open Food Facts categories (`catalog_external_ref.source_categories`) or are directly in a set of categories; stock says what most of them picked. Both take the sets as input, so it works for a product not saved yet. Like means having the narrowest of the new product's categories, the last in Open Food Facts' list. Dishes and deleted products don't count, and only a named shelf life is a pick to copy: not a product's own values, nor asking each time.
- **No two named shelf lives are the same** (C2): the name, and the date type, days and `usually_frozen` together, are checked in the transaction that writes them (`shelf_life_name_taken`, `shelf_life_values_taken`, with the other's ID). Days are compared as saved, so 1 month and 30 days are equal.
- **At least one length** is required unless the date type is `none`, which has none. The leftovers shelf life is made without any (E5a) and gets this check when it is edited.
- **"Estimated" (C11) is `stock_package.date_origin = default`** ([D](../d-stock/erd.md)); every operation that returns a package's date returns its origin with it.
- **Deleting a shelf life** (C2b) names what replaces it: another shelf life, a copy of its values for each product (`only_for`), or asking each time. Its products are moved and the row is deleted in one transaction; without a replacement it is refused while products use it (`shelf_life_in_use`, with how many). The row can go for good, since packages keep only their date.
- **Typed printed dates (C6) are read by one function in `shared/`** (`parsePrintedDate`), so the web app, a phone client and any other client read them the same way; stock's API takes the resulting date, never the typed text. The order of day, month and year of a full date is the household's setting `printed_date_order` (`dmy`, the default, or `mdy`), passed in by the caller, not taken from the locale; month and year alone are always month, then year. Without separators the length decides: 4 digits are month and year, 6 are day, month and a 2-digit year, 8 are day, month and a 4-digit year. Month and a 4-digit year need a separator (`03/2026`), because `032026` is a full date in some locales. A 2-digit year is 20yy. Anything else is refused with a code.
- A package's date is **worked out when something happens to it** (scanned in, opened, frozen, thawed) and stored on the package ([D](../d-stock/erd.md)). Changing a default later doesn't move dates already on packages.

```mermaid
erDiagram
  catalog_food ||..o| stock_food_shelf_life : "pick of"
  stock_shelf_life |o--o{ stock_food_shelf_life : "picked by"
  stock_household_settings |o--o| stock_shelf_life : "leftovers"
  identity_household ||..|| stock_household_settings : "settings of"
```

## Tables

### stock_shelf_life
A named shelf life of the household, or one product's own values (C2). Exactly one of `name` and `only_for` is set.
| Field | Type | Notes |
|---|---|---|
| id | id | |
| name | text, null | unique, ignoring case and extra spaces |
| only_for | ref → catalog.food, null | the one product whose own values these are; unique |
| date_type | enum(best_before, use_by, none) | C1; `none` = doesn't expire |
| sealed_days, opened_days, frozen_days, thawed_days | int, null | null = not set |
| sealed_unit, opened_unit, frozen_unit, thawed_unit | enum(day, month, year), null | the unit it was typed in, for showing it; set exactly when its days are, which are a whole number of it (a month is 30 days, a year 365) |
| usually_frozen | bool | default false |
| created_at, updated_at | timestamp | |

### stock_food_shelf_life
What one product picked (C2). Exactly one of the last two fields is set. A product with no row is asked for the date each time, best before.
| Field | Type | Notes |
|---|---|---|
| food_id | ref → catalog.food | a product; primary key |
| shelf_life_id | id → stock_shelf_life, null | |
| date_type | enum(best_before, use_by), null | without a shelf life: what the date asked for each time means |

### stock_household_settings
| Field | Type | Notes |
|---|---|---|
| id | int | always 1: the instance's one household has one row |
| expiring_soon_days | int | how many days before its date a package is expiring soon (D14): 0 to 365, 7 by default |
| reminder_time | text, null | local time for the daily expiry reminder (D14), e.g. `08:00` |
| leftovers_shelf_life_id | id → stock_shelf_life, null | E5a; null until the first dish, and again once that shelf life is deleted |
| printed_date_order | enum(dmy, mdy) | C6; the order a full printed date is typed in; default `dmy` |

## Working out a default
For a product and a storage state (sealed, opened, frozen, thawed):
1. **It picked a shelf life:** the date type, "usually frozen" and the state's days are that shelf life's.
2. **Otherwise** the date type is its own (best before without a row), it isn't usually frozen, and the days are unset.
3. **Unset days** mean the date must be typed for a sealed or frozen package, and opening, freezing or thawing leaves it as it is. A product that doesn't expire has no date to work out.

## Later
C9 (learn from use) needs no new table: it reads the scan-in history in `stock_movement` ([D](../d-stock/erd.md)), comparing typed dates with defaults.
