# B. The food list: data model

Part of the [Gramstock ERD](../../erd.md). Requirements: [prd.md](prd.md). Modules: **catalog** (the food list itself), **nutrition** (nutrient values, B3 and B5), **stock** (keep stocked, B9).

## Design notes
- **Special categories are marked, not found by name** (B20), so renaming one changes nothing. The host has the catalog make them at each start, which does nothing once they exist. A current category with the household language's word for one (`Fruit`, `Vegetable(s)`; `Fruit`, `Groente(n)`; case and accents ignored) is marked instead of making a second.
- **One table for both kinds of food.** Products and categories share `catalog_food`, because recipes, the plan, shopping and memberships all point at "a food" without caring which kind. Product-only fields live in `catalog_product`.
- **Memberships form a graph, not a tree.** `catalog_membership` is an edge from a category to a food (product or category). A food can have several parents (B2). The catalog refuses an edge that would create a loop.
- **Nutrition is not in the catalog.** Nutrient values live in the nutrition module, so a catalog + stock app carries no nutrition at all. Catalog has no idea what a kcal is.
- **Category ranges are computed, not stored** (B5). Nutrition walks the category down to its products, asks stock which of them are in stock (if stock is installed), and takes the min, max and average per nutrient. Fallbacks follow B5a.
- **Default nutrition is resolved on read, never copied** (B5b). A category's defaults are ordinary `nutrition_food_value` rows on the category. Nutrition asks catalog for a food's ancestors and applies the [overview's rule](../../erd.md#7-settings-that-flow-down-the-food-tree-b6) to each nutrient, without a pick: one nutrient in conflict leaves the food without any default. Categories in the other measure are passed over. Resolved values come only from stored rows, so there is no loop between a category's range and its products.
- **The form asks for the defaults of cards not saved yet:** `getFoodDefaults` takes the measure and the categories above the food with their distance, so a new product shows them before it exists.
- **Recipe outputs are products.** Each recipe owns one product in the catalog (its "finished dish"), so it can sit in categories (E5a), be an ingredient of other recipes (E5), and be a package in stock (D12). The catalog marks it as `prepared`, without knowing about recipes. See [E](../e-recipes-and-nutrition/erd.md).
- **A dish has operations of its own.** `save_dish` makes it (a loose product in grams) or renames it, and `archive_dish` archives it; only recipes calls them. The ordinary edit and delete refuse to rename or archive a `prepared` product (`food_is_dish`), so a recipe and its dish can't drift apart ([decision](../../decisions/recipes.md#2026-12-24-a-dish-is-renamed-and-deleted-only-from-its-recipe)). Its categories and barcodes stay editable as any product's.
- **Inherited settings (B6)** follow the rule in the [overview](../../erd.md#7-settings-that-flow-down-the-food-tree-b6). Density and average unit weight are catalog settings. Shelf life and keep-stocked don't inherit: they are stock's, shelf life picked per product ([C](../c-expiry-defaults/erd.md)) and keep-stocked set per category.
- **The average unit weight is never an amount** (B7). It is one number on the food. Recipes divide by it to show "about 3", and conversion multiplies by it to suggest a weight (E9b). USDA lists several sizes for some foods ("1 medium", "1 large"); the household can change the one filled in.
- **Spoons are units, not portions** (B7a): `tsp` (5 ml) and `tbsp` (15 ml) are defined once in `shared/` and convert through density, so there are no per-food spoon rows.
- **Densities are pre-filled, not asked for** (B8). When a food is created or matched, the density lookup in `sources/` fills `density_g_per_ml` from USDA FoodData Central portion weights (e.g. 1 cup = 244 g → 1.03 g/ml) or, if its licence allows, the FAO/INFOODS density table. A density set on a category flows down to its products (B6), but two categories that disagree give neither value: there is no pick for density. A food no source matches gets its density typed, or from weighing it while converting a pasted recipe (E9b); both are `manual`.
- **A typed density** is above 0 and at most 100 g/ml, which only catches a weight typed into the wrong box, with at most 3 decimals, and is held as whole thousandths like an amount. Catalog applies B6 to it itself and answers `densities(foods)`: the food's own, the one inherited and from where, the categories that disagree, or none. Every answer carries the density to use: for the last two it is the default.
- **Assumed density (B8a)** is `{min: 1 − margin, avg: 1.00, max: 1 + margin}` g/ml. The middle and the default margin are defined once in `shared/`; catalog answers the middle with each density, marked as `unset` or `conflict`, and whoever shows a range applies the margin. The household's own margin, in `catalog_household_settings`, isn't built. Nothing is stored on the food: `density_g_per_ml` stays null, which is what keeps it a data gap.
- **A value per 100 of the other measure** (`per_measure`) is converted when read, by the food's density or, with none, the assumed one, which makes it a range. It is never converted when saved, so a density set later corrects it. A category measured in the value's own unit takes it as stored, not converted there and back.
- **Mixed measures in a category:** a product measured the other way is converted with its density (B8) into the category's range and stock total. With none, the range takes the assumed density's ends and names the product, and the stock total takes the middle (B8a).
- **A measure change is a workflow** (B14), because other modules hold amounts in the food's measure: the host asks every installed module whether it refers to the food, nutrition converts its values with the density, then catalog changes `measure`. Any reference refuses it with the list.
- **Duplicate checks (B15) are computed** from the names (L12) and `catalog_external_ref`; nothing is stored, and for a near match confirming "it's different" just creates the food.
- **One create screen across modules (B17).** A food's settings live in several modules (catalog, nutrition, stock), so the UI creates the food's ID itself (rule 6.1) and sends catalog's create, then each installed module's settings for that ID. Every write is repeat-safe, so if one fails the form stays open and saving again resends them all without duplicates. Until it succeeds, the missing settings show as data gaps (B11). No workflow is needed: the user is there to retry.
- **Categories created in place (B16)** are an ordinary `catalog_food` row with `kind = category` and a membership edge to the food being set up, written in the same create call; `measure` comes from that food or the amount's unit.
- **The same product is refused** (B15): creating or changing a product so that another, neither deleted nor a dish, has the same `name`, `brand`, `package_size` and `measure` (names and brands compared ignoring case and extra spaces; loose products by name, among loose ones) fails with `product_exists`, which carries that product's ID. It is checked inside the write's transaction, repeating a create with the same ID still succeeds, and `save_dish` is exempt. An edit is checked only when it changes one of those (or `loose`), so two products that are the same already can still be edited. The form asks `findSameProduct` while the person types, so the rule is only the catalog's.
- **The near-match check is a query, not a refusal** (B15). The catalog offers `findDuplicates(name)`; the create screen calls it before saving and shows the matches, leaving out packaged products of another brand or size. The deterministic rule: the folded words of the two names (L12, punctuation dropped) are the same set once sorted. Archived foods and other households' foods are never matches, nor are two packaged products whose brand or package size differ.
- **Names and barcodes are text with limits.** A name or brand is NFC, trimmed, 1 to 200 characters. A barcode is trimmed and is **8 to 14 digits**, checked when it is saved and not when it is looked up, so a scan of anything else is simply unknown. No check digit is enforced.
- **A loose product has no brand or package size but may have barcodes** (B4): a brand on one is refused (`loose_product_has_no_brand`). Scanning its barcode means "ask how many g or ml" (D1): the catalog marks the product `loose`, stock and the UI do the asking.
- **A barcode has no amount** (B3): it only names a product. A scan adds a package of the product's `package_size`, and the package keeps that size whatever is changed later.
- **A product has any number of barcodes; the screens hold it to one** (B3). The food form shows the one added first (`listBarcodes` answers in that order). Saving touches only that one: changing it puts the new code in the old one's place (`replaceBarcode`), so it is the one shown next, and the others stay. The unknown-barcode panel offers only products without a barcode (D3), which it learns from `listAllBarcodes`, one request for the whole list.
- A packaged product can be stored without a package size, but the food form doesn't save one, and a scan of it is refused (`package_size_unknown`) until it has a size.
- **Archived foods** (rule 6.3) can be read, but not edited and not added to a category or given a barcode. **An archived category sets nothing** (B18): every module leaves its settings out, though what a category above it sets still reaches through it. It still counts as an ancestor for totals of what is short (D11); foods inside it are listed at the top level of the tree, since their category is hidden. An archived product keeps its barcodes: they stay taken, and scanning one finds the archived product so the caller can say so.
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
| special | enum(fruit, vegetable), null | B20: a special category, else null; unique among those set; never changes, and the food is never archived |
| archived_at | timestamp, null | archived, never deleted |
| merged_into_id | id → catalog_food, null | later (B12): references follow it |

A category's `measure` is what its range and stock totals are shown in. Products inside it measured the other way are converted with density (B8, B8a).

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

### catalog_external_ref
Where a food's data was pre-filled from, so it can be refreshed or contributed back (B13).
| Field | Type | Notes |
|---|---|---|
| id | id | |
| food_id | id → catalog_food | |
| source | enum(open_food_facts, usda_fdc) | |
| external_id | text | barcode or FDC id |
| name_language | text, null | the language of the name taken from the source, when it isn't the household's (L10) |
| source_categories | json, null | e.g. Open Food Facts category tags, used to suggest a shelf life (C2a) and categories (D3) |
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
| setting_key | text | namespaced: `catalog.unit_weight`, … |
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
Nutrient values per 100 of the food's measure, or of `per_measure`.
| Field | Type | Notes |
|---|---|---|
| food_id | ref → catalog.food | a product; or a category, for its default values (B5b) |
| nutrient_code | text → nutrition_nutrient | primary key with `food_id` |
| per_100 | decimal | at most 3 decimals, in the nutrient's unit; typed values above what 100 g can hold (100 g of a nutrient, 900 kcal of energy) are refused for a value per 100 g |
| per_measure | enum(g, ml), null | what `per_100` is per 100 of when that isn't the food's measure; null otherwise, and for a typed value (B3) |
| source | enum(open_food_facts, usda_fdc, label, manual) | |
| is_estimate | bool | true for a category's default values (B5b): they stand in for a product's own |

Recipe outputs (prepared products) have **no rows** here: their values are computed from the recipe (E4). An unknown nutrient has no row either, never a 0. A person changes a food's values as a whole, checked with `updated_at` like any other edit, in `nutrition_food` (`food_id`, `created_at`, `updated_at`).

## stock tables

### stock_keep_stocked
B9. Any product inside the category counts.
| Field | Type | Notes |
|---|---|---|
| id | id | |
| food_id | ref → catalog.food | a category; unique |
| min_amount | decimal | in the category's measure; above 0 |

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
| The default values that apply to a food (B5b) | nutrition | `nutrition_food_value` of the categories above it, ancestors from catalog |
| Ancestors with distance | catalog | `catalog_membership` |
| Descendants of a category (every food inside, each once, archived included) | catalog | `catalog_membership` |
| Data gaps (B11) | each module, combined by the UI | each module's own tables |

## Events
- `catalog.food.created`, `catalog.food.updated`, `catalog.food.archived`, `catalog.food.merged` (later)
- `catalog.membership.changed`: nutrition drops cached ranges; stock recomputes category totals.
- `catalog.settings.changed`: a person's catalog settings changed.

## Open questions
- **Near-miss duplicates (B15).** "Cumin" and "Cumin ground" should be flagged, but the docs define no matching rule: one name containing all the words of the other would also match "Pasta" with "Pasta sauce", which is a different food. Until the rule is chosen, only names with the same words are matched. A candidate rule needs examples from the household's real food list to judge.
- **Built but not confirmed by the product owner:** the limits on names and barcodes, and where archived categories' foods are listed (both in the design notes above).
