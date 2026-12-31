# Changelog: stock

Versions follow semantic versioning; a breaking contract change is a new major version (ERD section 3).

## Unreleased
- Screens: the household settings' "Scanner address" card (D17).
- Contract version 0.20.0, breaking: only an organiser changes the household settings; anyone else is refused with `owner_only`, and the settings page shows them without a way to change them (A2).
- Contract version 0.19.0: a category's minimum in stock (B9): `keepStocked`, `setKeepStocked` and `belowMinimum`, with the event `stock.keep_stocked.changed` and the errors `not_a_category`, `food_kept_stocked` and `keep_stocked_changed_since_read`. A food with a minimum can't be marked not stocked (B9a). New table `stock_keep_stocked`.
- Screens: Home's lines for packages expired, overdue, expiring soon and open, and for shortfalls ("check stock") (H2, D11). The stock view can open on a status filter.
- Contract version 0.18.0, breaking: the household settings carry `expiring_soon_days` (0 to 365, 7 until changed), which `updateHouseholdSettings` requires, and `expiryList` without `within_days` uses it (D14). Migration adds the column. Screens: the "Expiry caution" card in settings.
- Contract version 0.17.0, breaking: `left_out` is gone from `available` and the cooking plan. A product measured the other way from its category counts at its density, 1 g/ml where none is set (B8a).
- Contract version 0.16.0: `liveCooks`, called in process by the host: the cooks whose leftovers are still there (E4).
- Contract version 0.15.0: sealed packages follow a product's corrected package size (D18). New movement kind `set_size`; `followCatalog` handles the catalog's events; the storage port gains `getLastHandled` and `putLastHandled`, the catalog port `listEvents`; new table `stock_subscription`.
- A package's amount can be corrected up to the product's package size as it is now, which the package takes, not the size it was added with (D18).
- Screens: adding a package and attaching a barcode list a product of exactly the name typed first.
- Contract version 0.14.0: `mostPickedShelfLife`, `POST /stock/shelf-lives/most-picked`, says which shelf life most of some products picked (C2a). Screens: an unknown barcode's panel says the shelf life is filled in too.
- Screens: the settings page says what estimated dates are, under "About food dates" (C11).
- Contract version 0.13.0: a lot of `availableOn` carries `date_origin`, so a caller can mark a worked-out date (C11).
- A migration drops the value columns of `stock_food_shelf_life` from before shelf lives had names, and makes `shelf_life_id` a foreign key.
- Screens: a date worked out from a shelf life says "estimated", on the list of what was just scanned in, on a package and in the table (C11).
- Contract version 0.12.0, breaking: shelf lives are named and a product picks one, sets values of its own or asks for a date each time (C2). `listShelfLives`, `createShelfLife`, `updateShelfLife` and `deleteShelfLife` are new; `setFoodShelfLife` takes a `pick`, `effectiveShelfLife` answers with the pick and its values, and `getFoodShelfLife`, `clearFoodShelfLife`, `date_type_required` and the `unknown_type` status are gone: a product with no pick asks for a best-before date. Food categories pass nothing down to dates. `setLeftoversShelfLife` gives a new dish "Leftovers" (E5a). New event `stock.shelf_lives.changed`; new table `stock_shelf_life`, and `stock_household_settings` gains `leftovers_shelf_life_id`.
- Also in 0.12.0, breaking: the household's `caution` is gone, as there is no built-in table it could choose from (C5); a migration drops the column.
- Scanning a barcode adds a package of the product's size, since barcodes have no amount. An unknown barcode's panel offers "Create a new product" first, and only products without a barcode can be given it (B3, D1, D3).
- Contract version 0.11.0, breaking: `scanIn` takes one `id` and answers one package, and `package_count_mismatch` is gone, since a barcode adds one package (B3).
- Scanning a barcode with its own amount adds packages of that size, without asking a loose product how much; an unknown barcode given to a product can have the amount typed (B3, D1, D3).
- Screens: `SettingsView` can open on a tab (`open`), for a link to your own settings.
- Screens: a category's total is shown in its own measure, converting by density.
- Contract version 0.10.0, breaking: a product measured the other way from its category counts towards it, converted by its density, and is drawn from when cooking (D4, D7, B8). A holding carries `own_amount`, a planned deduction is in its package's product's measure, and the catalog port gains `densities`.
- Contract version 0.9.0: `availableOn` says what there is of several foods package by package, in the order cooking takes them, and which are past their date today and by a day to come (D7a, F14).
- Screens: the word "More", for the phone bar's last place.
- Screens: `SettingsView` takes other modules' household cards (A2), and its own setting is drawn as a card.
- Contract version 0.8.0: a cook's dry run takes packages past their date last, marks them (`past`, `optional`) and can leave packages out (`without`); `applyDeductions` refuses one not named in `past_date_ok` (`package_past_date`); `availableMany` can leave out expired packages, those past their date, or named ones (D7a, E8).
- Contract version 0.7.0: a line of a cook's dry run can be `optional` (shared out after the required ones, never a shortfall), leftovers can carry their default date as a default (`date_is_default`), and `checkUndoCook` says why a cook can't be undone (D11, D12, F8a).
- Contract version 0.6.0: a cook's deductions (`planDeductions`, `applyDeductions`), shortfalls (`listShortfalls`), leftovers (`addPackages` with `cook_id`) and `undoCook` (D7, D11, D12, F8a). Packages and movements carry `cook_id`, movements also `previous_date_origin`; new table `stock_shortfall`. The storage port lists by cook and keeps shortfalls.
- UI: `FoodStock` shows one food's stock, with the package actions, in another screen's panel (D13).
- Contract version 0.5.0: `availableMany` answers for several foods at once, and a stocked food says which products its amount is made of and how much is frozen (D4, E8).
- UI: the settings page says when the settings changed since it opened and saves against the version it opened with (J8); a "not live" message for the shell.
- Contract version 0.2.0: the household settings carry `printed_date_order` (`dmy` or `mdy`, C6), and `updateHouseholdSettings` requires it. Migration adds the column with default `dmy`.
- First slice: shelf-life settings with inheritance, adding packages (by hand, by barcode, loose, multipack), open, freeze, thaw, scan out and tap out, stock totals, `in_stock_products`, the expiry list, the in-memory storage adapter.
- Events (ERD section 12), HTTP routes with a generated OpenAPI file (contract version 0.1.0), and a SQLite storage adapter with its migration.
