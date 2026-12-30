# Changelog: catalog

Versions follow semantic versioning; a breaking contract change is a new major version (ERD section 3).

## Unreleased
- Contract version 0.18.0: `listLowestCategories`, `GET /catalog/categories/lowest`, gives the categories with no other category inside them, without the special ones (K6). Additive.
- UI: a category's form has "Minimum in stock" (B9), kept by stock. It is refused for a food never kept in stock (B9a).
- UI: the form's "Counts as fruit or vegetables" and the list's guess chip are gone: the two categories decide it (I3).
- Contract version 0.17.0: a food says whether it is `special`, and the household has a Fruit and a Vegetable category (B20), made by `setUp`. `archiveFood` refuses them (`food_is_special`), and their form says they can be renamed but not deleted. A new column, with a migration.
- UI: a category's form has its default nutrition, and a product's shows its categories' defaults in the empty boxes (B5b).
- UI: a loose product's nutrition can be picked from a search of USDA's Foundation Foods (B4).
- UI: a label per 100 of the other unit fills the boxes converted, says so, and is saved as the label has it (B3).
- Contract version 0.16.0, breaking: every answer of `densities` carries the `density` to use, 1 g/ml where nothing sets one (B8a). The density box shows it as a placeholder and says it is a guess, a category's nutrition names the foods guessed, and a looked-up label per 100 of the other unit is converted.
- UI: a product or category says whether it counts as fruit or vegetables, a guess can be confirmed, and "Data gaps" lists the unconfirmed guesses, for a person with nutrition on (I3, B11).
- `catalog.food.changed` carries `previous_package_size` when one package size replaced another, so stock can follow it (D18).
- Screens: the family tree's search lists a food of exactly the name typed first (B16).
- Screens: the shelf life picker is searched by typing a name (C2).
- Contract version 0.15.0: `likeProducts`, `POST /catalog/products/like`, says which products a new one is like (C2a). The storage port gains `listAllExternalRefs`. Screens: a new product's form starts with a suggested shelf life and says where it is from.
- Screens: the shelf-life editor says what estimated dates are (C11).
- A deleted category gives its foods no density any more; what is above it still reaches through (B18).
- Contract version 0.14.0, breaking: `createFood` and `updateFood` refuse a product that is the same as another (`product_exists`); new `findSameProduct`. The food form says so while it is typed, and no longer warns about a similar name in another brand or size (B15).
- UI: the food form's Save button is off while something is missing or wrong, and what was typed wrong is marked at once.
- Contract version 0.13.0: `replaceBarcode` puts another barcode where one of a product's was. The food form uses it, so a changed barcode stays the one shown (B3).
- Contract version 0.12.0, breaking: barcodes have no `amount`, and `barcode_needs_amount` and `loose_barcode_has_no_amount` are gone; `setBarcode` takes 8 to 14 digits; `listBarcodes` answers the one added first first; new `listAllBarcodes`. A migration drops the column (B3). The food form has one barcode box, always asks a packaged product's size, and says beside Save what is missing.
- Contract version 0.11.0, breaking: barcodes have no `packages_per_scan`; a packaged product's barcode needs an `amount` and a loose product's takes none. The food form asks for the amount beside each barcode and takes the package size from them (B3, B4). Two migrations; existing barcodes get the product's package size.
- Contract version 0.10.0: a barcode can have its own `amount` in g or ml, typed on the food form (B3). A new column, with a migration.
- UI: the food list marks the products that lack a value, and has "All" and "Data gaps" filters, for a person with nutrition on (B11).
- UI: a new food from a barcode has its label's values filled in, says when carbohydrate needs a look at the package, and keeps where it came from (B3, D3, L11).
- Contract version 0.9.0: where a food was filled in from (`catalog_external_ref`: source, ID there, the name's language and the source's categories), with `setExternalRef` and `externalRefs` (B13, D3). A new table, with a migration.
- UI: the food form has the density, showing what its categories give it or that they disagree (B6, B8).
- Contract version 0.8.0: a food has a density (`density_g_per_ml`, `density_source`), typed when it is made or edited, and `densities` gives the one that applies to each food, inherited from its categories (B6, B8). Two new columns, with a migration.
- UI: the food list has a search box for name, brand or barcode (B10).
- Contract version 0.7.0: a product says whether it is `listed`. `saveDish` can make the dish of one planned meal unlisted, which `listFoods`, `browse` and `findDuplicates` leave out (B15, F14). A new column, with a migration.
- UI: the food form can be shown in another screen's panel (`embedded`).
- UI: a card on the food form can be changed to another food without renaming either (B2, B16). A save now takes lines out before it adds them.
- UI: a line taken off a card and put back on the food form is no longer removed on save.
- UI: the food form takes a link to the recipe from the shell, shown on a recipe's dish (E5a).
- Contract version 0.6.0: a product says whether it is `prepared`, the dish of a recipe (E1). A new column, with a migration. `saveDish` and `archiveDish` make, rename and archive a dish for the recipes module, and `updateFood` and `archiveFood` refuse to rename or archive one (`food_is_dish`).
- UI: the food form says when the food changed since it opened, keeps what was typed, and offers to reload (J8, rule 6.12).
- Contract version 0.3.0: `listFoods` reads every food that is not archived, by name (B10, D1), for a screen that lets someone pick a food. Additive.
- Contract version 0.2.0: `getFoods` reads several foods in one call (B10, D13), so a screen with hundreds of rows makes one request. Additive: nothing existing changes.
- First slice: foods (products and categories), membership with loops refused, barcodes, inheritance choices, duplicate check by name, in-memory storage adapter.
- Events (ERD section 12), HTTP routes with a generated OpenAPI file (contract version 0.1.0), and a SQLite storage adapter with its migration.
- `descendants`: every food inside a category at any depth, each once (D4). The `Catalog` interface now lives in the contract package.
