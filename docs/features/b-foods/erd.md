# B. The food list: data model

Part of the [Gramstock ERD](../../erd.md). Requirements: [prd.md](prd.md). Modules: **catalog** (the food list itself), **nutrition** (nutrient values, B3 and B5), **stock** (keep stocked, B9).

## Design notes
- **One table for both kinds of food.** Products and categories share `catalog_food`, because recipes, the plan, shopping and memberships all point at "a food" without caring which kind. Product-only fields live in `catalog_product`.
- **Memberships form a graph, not a tree.** `catalog_membership` is an edge from a category to a food (product or category). A food can have several parents (B2). The catalog refuses an edge that would create a loop.
- **Nutrition is not in the catalog.** Nutrient values live in the nutrition module, so a catalog + stock app carries no nutrition at all. Catalog has no idea what a kcal is.
- **Category ranges are computed, not stored** (B5). Nutrition walks the category down to its products, asks stock which of them are in stock (if stock is installed), and takes the min, max and average per nutrient. Fallbacks follow B5a.
- **Recipe outputs are products.** Each recipe owns one product in the catalog (its "finished dish"), so it can sit in categories (E5a), be an ingredient of other recipes (E5), and be a package in stock (D12). The catalog marks it as `prepared`, without knowing about recipes. See [E](../e-recipes-and-nutrition/erd.md).
- **A dish has operations of its own.** `save_dish` makes it (a loose product in grams) or renames it, and `archive_dish` archives it; only recipes calls them. The ordinary edit and delete refuse to rename or archive a `prepared` product (`food_is_dish`), so a recipe and its dish can't drift apart ([decision](../../decisions/recipes.md#2026-12-24-a-dish-is-renamed-and-deleted-only-from-its-recipe)). Its categories, barcodes and shelf life stay editable as any product's.
- **Inherited settings (B6)** follow the rule in the [overview](../../erd.md#7-settings-that-flow-down-the-food-tree-b6). Density and average unit weight are catalog settings; shelf life is stock's ([C](../c-expiry-defaults/erd.md)); food group is nutrition's ([I](../i-targets-and-guidelines/erd.md)).
- **The average unit weight is never an amount** (B7). It is one number on the food. Recipes divide by it to show "about 3", and conversion multiplies by it to suggest a weight (E9b). USDA lists several sizes for some foods ("1 medium", "1 large"); the household can change the one filled in.
- **Spoons are units, not portions** (B7a): `tsp` (5 ml) and `tbsp` (15 ml) are defined once in `shared/` and convert through density, so there are no per-food spoon rows.
- **Densities are pre-filled, not asked for** (B8). When a food is created or matched, the density lookup in `sources/` fills `density_g_per_ml` from USDA FoodData Central portion weights (e.g. 1 cup = 244 g → 1.03 g/ml) or, if its licence allows, the FAO/INFOODS density table. A density set on a category flows down to its products (B6), but two categories that disagree give none: there is no pick for density. A food no source matches gets its density typed, or from weighing it while converting a pasted recipe (E9b); both are `manual`.
- **A typed density** is above 0 and at most 100 g/ml, which only catches a weight typed into the wrong box, with at most 3 decimals, and is held as whole thousandths like an amount. Catalog applies B6 to it itself and answers `densities(foods)`: the food's own, the one inherited and from where, the categories that disagree, or none.
- **Assumed density (B8a)** is `{min: 1 − margin, avg: 1.00, max: 1 + margin}` g/ml, with the margin from `catalog_household_settings` (default 15 %, the default defined once in `shared/` next to the spoon units). Catalog provides `assumed_density(household)`; nutrition is the only module that needs the ends, since everything that needs one number uses `avg`, which is always 1 g/ml. Nothing is stored on the food: `density_g_per_ml` stays null, which is what keeps it a data gap. Converting with it returns a range typed as assumed (`AssumedDensity`), so code can't mistake it for a real density, and callers that need one number take `avg` explicitly.
- **Mixed measures in a category:** if a category holds products in g and in ml and a product has no density from any source, that product is **left out of the category's range and stock total** and listed as a data gap (B11), naming the product. The assumed density (B8a) is for recipe lines only: a category range or stock total never mixes units on an assumption.
- **A measure change is a workflow** (B14), because other modules hold amounts in the food's measure: the host asks every installed module whether it refers to the food, nutrition converts its values with the density, then catalog changes `measure`, converting barcode amounts with it. Any reference, or a missing density, refuses it with the list of reasons.
- **Duplicate checks (B15) are computed** on create from the folded names (L12) and `catalog_external_ref`; nothing is stored, and confirming "it's different" just creates the food.
- **One create screen across modules (B17).** A food's settings live in several modules (catalog, nutrition, stock), so the UI creates the food's ID itself (rule 6.1) and sends catalog's create, then each installed module's settings for that ID. Every write is repeat-safe, so if one fails the form stays open and saving again resends them all without duplicates. Until it succeeds, the missing settings show as data gaps (B11). No workflow is needed: the user is there to retry.
- **Categories created in place (B16)** are an ordinary `catalog_food` row with `kind = category` and a membership edge to the food being set up, written in the same create call; `measure` comes from that food or the amount's unit. Membership is optional: a product with no edges is valid.
- **The duplicate check is a query, not a refusal** (B15). The catalog offers `findDuplicates(name)`; the create screen calls it before saving and shows the matches. `create` never refuses for a duplicate, so confirming "it's different" is simply a create. The deterministic rule: the folded words of the two names (L12, punctuation dropped) are the same set once sorted. Archived foods and other households' foods are never matches.
- **Names and barcodes are text with limits.** A name or brand is NFC, trimmed, 1 to 200 characters. A barcode is trimmed, 1 to 64 characters without spaces; no length or check digit is enforced, because shops also print their own codes.
- **A loose product has no brand but may have barcodes** (B4): a brand on one is refused (`loose_product_has_no_brand`). A loose product has no fixed package size, so scanning its barcode means "ask how many g or ml" (D1): the catalog marks the product `loose`, stock and the UI do the asking. Its barcodes have no `amount`: making a product loose clears them.
- **A barcode's `amount`** (B3) is the size of the package a scan adds. A packaged product's barcode needs one (`barcode_needs_amount`) and a loose product's takes none (`loose_barcode_has_no_amount`). It is checked like a package size: above 0, at most 3 decimals, in the product's measure. Stock reads it from `findByBarcode` and gives it to the package, so a package keeps its own size whatever is changed later.
- **A product's `package_size`** stays beside them, for packages added by hand and for the product's name (B19). The food form asks for it only when there is no barcode, and otherwise keeps the one it had while a barcode still has that amount, else takes the first barcode's.
- A barcode without an amount on a packaged product with no package size can still be stored, from before amounts were required: its scan is refused (`package_size_unknown`) until the food form is saved with one.
- **Archived foods** (rule 6.3) can be read, but not edited and not added to a category or given a barcode. An archived category still counts as an ancestor, so settings set on it keep flowing down (the household archived the category, not what it said about its foods); foods inside it are listed at the top level of the tree, since their category is hidden. An archived product keeps its barcodes: they stay taken, and scanning one finds the archived product so the caller can say so.
- **Pick of an inherited setting** (B6) must name a category that is above the food. A pick whose category later leaves the food's ancestors stays stored and is reported as stale by the shared rule, never applied.
- **Data-gap reports (B11) are computed** by asking each installed module what it's missing for a food. No table.

```mermaid
erDiagram
  catalog_food ||--o| catalog_product : "is a"
  catalog_food ||--o{ catalog_membership : "parent (category)"
  catalog_food ||--o{ catalog_membership : "child"
  catalog_product ||--o{ catalog_barcode : has
  catalog_food ||--o{ catalog_external_ref : "came from"
  catalog_food ||--o{ catalog_inheritance_choice : "for"
  nutrition_nutrient ||--o{ nutrition_food_value : "measured as"
  catalog_food ||..o{ nutrition_food_value : "values of"
  catalog_food ||..o{ stock_keep_stocked : "kept stocked"
```

## catalog tables

### catalog_food
| Field | Type | Notes |
|---|---|---|
| id | id | |
| kind | enum(product, category) | B1 |
| name | text | as the household typed it, any script (L13); searched in a folded form (L12) |
| measure | enum(g, ml) | the food's base unit; every amount and nutrient value for it uses this |
| density_g_per_ml | decimal, null | B8; inheritable; pre-filled from a data source |
| density_source | enum(usda_fdc, fao_infoods, manual), null | where the density came from |
| unit_weight | decimal, null | B7: an average unit, in the food's measure; above 0; inheritable; null = not a unit item, or inherited |
| unit_weight_source | enum(usda_fdc, manual), null | where the unit weight came from |
| image_ref | text, null | file or URL |
| archived_at | timestamp, null | archived, never deleted |
| merged_into_id | id → catalog_food, null | later (B12): references follow it |

A category's `measure` is what its range and stock totals are shown in. Products inside it measured the other way are converted with density, or counted separately if density is unknown.

### catalog_product
Extra fields for `kind = product`.
| Field | Type | Notes |
|---|---|---|
| food_id | id → catalog_food | primary key |
| brand | text, null | |
| package_size | decimal, null | in the food's measure (B3); null for loose products bought by weight |
| loose | bool | B4: no brand; scanned in by entering an amount |
| listed | bool | false for the dish of a meal from a template (F14), set by recipes when it makes the dish: the food list, the pickers and the duplicate check leave it out, and the stock view shows it while there is some ([decision](../../decisions/recipes.md#2026-12-24-a-template-meals-dish-stays-out-of-the-food-list)) |
| prepared | bool | the finished output of a recipe; recipes knows which one. Its name, measure and archiving change only through the recipe ([decision](../../decisions/recipes.md#2026-12-24-a-dish-is-renamed-and-deleted-only-from-its-recipe)) |

### catalog_membership
| Field | Type | Notes |
|---|---|---|
| category_id | id → catalog_food | must be `kind = category` |
| member_id | id → catalog_food | product or category; primary key with `category_id` |

### catalog_barcode
| Field | Type | Notes |
|---|---|---|
| barcode | text | unique |
| product_id | id → catalog_product | a product can have several (B3) |
| amount | decimal, null | the size of the package a scan adds, in the product's measure (B3); null for a loose product's (B4) |

### catalog_external_ref
Where a food's data was pre-filled from, so it can be refreshed or contributed back (B13).
| Field | Type | Notes |
|---|---|---|
| id | id | |
| food_id | id → catalog_food | |
| source | enum(open_food_facts, usda_fdc) | |
| external_id | text | barcode or FDC id |
| name_language | text, null | the language of the name taken from the source, when it isn't the household's (L10) |
| source_categories | json, null | e.g. Open Food Facts category tags, used to suggest categories (D3), shelf life (C3) and food group (I3) |
| fetched_at | timestamp | |

### catalog_household_settings
| Field | Type | Notes |
|---|---|---|
| id | int | always 1: the instance's one household has one row |
| assumed_density_margin_pct | int | B8a; 0–90, default 15; anything outside is refused |

### catalog_person_settings
| Field | Type | Notes |
|---|---|---|
| person_id | ref → identity.person | primary key |
| product_name_format | text | B19; must contain `{name}`, at most 200 characters; default `{name} - {amount} - ({brand})`. A person who never changed it has no row |

### catalog_inheritance_choice
The household's pick when two categories at the same distance disagree on a setting (B6).
| Field | Type | Notes |
|---|---|---|
| food_id | id → catalog_food | |
| setting_key | text | namespaced: `catalog.unit_weight`, `stock.shelf_life`, `nutrition.food_group`, … |
| winning_category_id | id → catalog_food | primary key: `food_id` + `setting_key` |

## nutrition tables

### nutrition_nutrient
Built in: a list in the module, not a table in the database ([decision](../../decisions/nutrition-and-planning.md#2026-12-26-nutritions-built-in-data-is-files-in-the-module)).
| Field | Type | Notes |
|---|---|---|
| code | text | primary key: `energy_kcal`, `protein`, `carbohydrate`, `fat`, `fibre`, `sugars`, `saturated_fat`, `salt`; the name shown is translated in message files by code (L8) |
| unit | enum(kcal, g, mg, µg) | |
| sort_order | int | |

New nutrients (vitamins, minerals) are new rows, not new columns.

Each code has one meaning everywhere (L11): `energy_kcal` is kcal (kJ is a display choice), `carbohydrate` excludes fibre, `salt` is salt, not sodium. Source adapters convert before writing; see [L](../l-languages-and-regions/erd.md#converting-source-data-l11).

### nutrition_food_value
Nutrient values per 100 of the food's measure.
| Field | Type | Notes |
|---|---|---|
| food_id | ref → catalog.food | a product; or a category, for the B5a last-resort estimate |
| nutrient_code | text → nutrition_nutrient | primary key with `food_id` |
| per_100 | decimal | at most 3 decimals, in the nutrient's unit; typed values above what 100 g can hold (100 g of a nutrient, 900 kcal of energy) are refused for a food in g |
| source | enum(open_food_facts, usda_fdc, label, manual) | |
| is_estimate | bool | true for a category's fallback USDA entry (B5a) |

Recipe outputs (prepared products) have **no rows** here: their values are computed from the recipe (E4). An unknown nutrient has no row either, never a 0. A person changes a food's values as a whole, checked with `updated_at` like any other edit, in `nutrition_food` (`food_id`, `created_at`, `updated_at`).

## stock tables

### stock_keep_stocked
B9. On a category, any product inside it counts.
| Field | Type | Notes |
|---|---|---|
| id | id | |
| food_id | ref → catalog.food | product or category; unique |
| min_amount | decimal, null | in the food's measure |
| min_sealed_packages | int, null | ≥ 1; sealed, non-empty packages of the food (or of any product inside the category); 1 = "one sealed spare" |

Exactly one of `min_amount` and `min_sealed_packages` is set.

### stock_untracked_food
B9a: foods never kept in stock. Set per food; not inherited.
| Field | Type | Notes |
|---|---|---|
| food_id | ref → catalog.food | primary key |

A food listed here can have no packages, keep-stocked rule or shortfall: stock refuses them with the reason.

## Computed, not stored
| Value | Computed by | From |
|---|---|---|
| Category nutrition range (min, max, average, product list, which fallback) | nutrition | memberships, `nutrition_food_value`, in-stock products from stock (optional) |
| Ancestors with distance | catalog | `catalog_membership` |
| Descendants of a category (every food inside, each once, archived included) | catalog | `catalog_membership` |
| Data gaps (B11) | each module, combined by the UI | each module's own tables |

## Events
- `catalog.food.created`, `catalog.food.updated`, `catalog.food.archived`, `catalog.food.merged` (later)
- `catalog.membership.changed`: nutrition drops cached ranges; stock recomputes category totals.
- `catalog.settings.changed`: nutrition drops cached recipe values that used an assumed density.

## Open questions
- **Near-miss duplicates (B15).** "Cumin" and "Cumin ground" should be flagged, but the docs define no matching rule: one name containing all the words of the other would also match "Pasta" with "Pasta sauce", which is a different food. Until the rule is chosen, only names with the same words are matched. A candidate rule needs examples from the household's real food list to judge.
- **Built but not confirmed by the product owner:** the limits on names and barcodes, and how archived categories behave (both in the design notes above).
