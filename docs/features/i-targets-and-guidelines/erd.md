# I. Targets and guidelines: data model

Part of the [Gramstock ERD](../../erd.md). Requirements: [prd.md](prd.md). Module: **nutrition**.

## Design notes
- **Nutrition on/off is per person and lives here** (A4), not in identity.
- **One built-in guideline: WHO's healthy diet recommendations** (I2), shipped as a file in the nutrition module with a version, each rule citing its WHO source ([decision](../../decisions/nutrition-and-planning.md#2026-12-26-nutritions-built-in-data-is-files-in-the-module)). Its rules fill each person's limits and minima when nutrition is switched on, and at the host's start for people who had it on already, only where the person never had a row, so an emptied box stays empty. The rows are valid from that day; after that the person's own rows are what count, and editing them doesn't touch the guideline.
- **Food groups belong to the guideline** and are tagged per household on products or categories (I3), **pre-filled from built-in match rules** (Open Food Facts category codes; no words in names yet, [why](../../decisions/nutrition-and-planning.md#2026-12-29-food-groups-are-matched-by-open-food-facts-category-codes-not-by-name)) and confirmed later. A match is worked out when it is needed, from the food's name and its source's categories (`catalog_external_ref`), so foods already in the list and better rules need nothing done; only what the household answered is stored ([decision](../../decisions/nutrition-and-planning.md#2026-12-26-a-food-group-match-is-worked-out-not-stored)). In the author's current system none of 197 guessed food groups was ever confirmed by hand, so the flags must work from good guesses that are clearly marked. A tag on a category flows down the tree (B6), with setting key `nutrition.food_group`.
- **Targets are rows, not columns**, one per nutrient and kind, so new nutrients need no schema change.
- **Targets have a start date.** Changing a target adds a row valid from that day instead of overwriting, so each past day is judged against the targets of that day (F10) and trends can show when targets changed.
- **How close counts has no start date,** unlike a target: a mark is worked out when it is shown and never saved, so a change re-marks past days too (I1).
- **Food groups are separate from categories.** They're nutrition's concept, tagged onto catalog foods; making them categories would put guideline ideas into the user's own category tree and into the catalog, which must stay usable without nutrition.
- **Grams of a group** follow the food: all of a product in the group, 100 g per 100 (1 ml counts as 1 g, as in a recipe's finished weight). A dish counts its ingredients, weighed raw, so a cooked-down sauce can hold more than 100 g per 100 g. A category counts the range over the same products as its nutrients (B5a); one with nothing inside has its own answer. Canned and dried fruit and vegetables count at their weight, as WHO doesn't say otherwise.
- **Weights only:** food-group rules are in grams ("400 g of fruit and veg a day"), never in portion counts.

```mermaid
erDiagram
  identity_person ||..o| nutrition_person_settings : "settings"
  identity_person ||..o{ nutrition_target : "has"
  nutrition_nutrient |o--o{ nutrition_target : "for"
  nutrition_food_group |o--o{ nutrition_target : "for"
  nutrition_guideline ||--o{ nutrition_guideline_rule : has
  nutrition_guideline ||--o{ nutrition_food_group : defines
  nutrition_food_group |o--o{ nutrition_guideline_rule : "about"
  nutrition_nutrient |o--o{ nutrition_guideline_rule : "about"
  nutrition_food_group ||--o{ nutrition_food_group_tag : "tagged as"
  catalog_food ||..o{ nutrition_food_group_tag : "in group"
```

## Tables

### nutrition_person_settings
| Field | Type | Notes |
|---|---|---|
| person_id | ref → identity.person | primary key |
| tracking | bool | A4; off by default |
| tracking_since | date, null | the first day of the current stretch with `tracking` on; days are saved from the earliest one in the household, or from [`saving_since`](../f-week-planner/erd.md#nutrition_household_settings) if that is later (F10) |
| energy_unit | enum(kcal, kJ), null | L5; display only, values stay in kcal; null = the usual one of the household's country |
| on_target_percent | int | I1; 1 to 99, 10 by default: a value this close to its target is marked on target (F6) |
| close_percent | int | I1; more than `on_target_percent`, up to 99, 20 by default: this close is marked close, further is off |
| private | bool | later (A8): hide targets and totals from the rest of the household |

### nutrition_target
I1.
| Field | Type | Notes |
|---|---|---|
| id | id | |
| person_id | ref → identity.person | |
| nutrient_code | text → nutrition_nutrient, null | one of these two is set |
| food_group_code | text → nutrition_food_group, null | |
| kind | enum(target, min, max) | kcal, protein, carbohydrate and fat are targets; fibre and fruit and veg are minima; sugars, saturated fat, total fat and salt are maxima. Fat can have both a target and a maximum |
| amount | decimal, null | per day; null = no target from this day on |
| unit | enum(absolute, percent_energy) | absolute = the nutrient's unit, or grams for a food group; a share of energy is for saturated fat and total fat |
| origin | enum(guideline, manual) | |
| valid_from | date | the first day this value applies; a change adds a new row |

Unique: `person_id` + `nutrient_code` or `food_group_code` + `kind` + `valid_from`; a second change on the same day replaces the first. The target for a day is the row with the latest `valid_from` on or before it.

The rest of the guideline is **built in**: `nutrition_guideline`, `nutrition_food_group`, `nutrition_guideline_rule` and `nutrition_food_group_match` are files in the module, not database tables. Each version of the guideline is kept, because saved days name the one they were judged by.

### nutrition_guideline
| Field | Type | Notes |
|---|---|---|
| id | id | |
| code | text | stable, e.g. `who_healthy_diet`; name and explanations are translated in message files (L8) |
| version | text | |
| sources | json | the WHO documents its rules come from, with links |

### nutrition_food_group
| Field | Type | Notes |
|---|---|---|
| id | id | |
| guideline_id | id → nutrition_guideline | |
| code | text | `fruit_veg` at launch (excludes starchy roots); the name shown is translated in message files (L8) |

### nutrition_guideline_rule
What the guideline flags (F7) and the default targets it fills (I2).
| Field | Type | Notes |
|---|---|---|
| id | id | |
| guideline_id | id → nutrition_guideline | |
| nutrient_code | text → nutrition_nutrient, null | one of these two is set |
| food_group_id | id → nutrition_food_group, null | |
| period | enum(day, week) | |
| kind | enum(min, max, target) | |
| amount | decimal | in the nutrient's unit, or grams for a food group |
| unit | enum(absolute, percent_energy) | e.g. saturated fat as % of energy |

### nutrition_food_group_tag
What the household answered. A food without a row has the tag its categories give it (B6), else what the match rules say, unconfirmed.
| Field | Type | Notes |
|---|---|---|
| food_id | ref → catalog.food | product or category, never a dish, which counts by its recipe; primary key with `food_group_code` |
| food_group_code | text → nutrition_food_group | |
| in_group | bool | true = confirmed or added; false = the household removed it, and a later match doesn't bring it back. Categories that disagree give no answer until one is picked or the food has its own ([why](../../decisions/nutrition-and-planning.md#2026-12-29-categories-that-disagree-about-a-food-group-give-no-answer)) |

### nutrition_food_group_match
Rules for pre-filling tags (I3).
| Field | Type | Notes |
|---|---|---|
| id | id | |
| food_group_id | id → nutrition_food_group | |
| kind | enum(off_category, usda_category, name_keyword) | |
| value | text | e.g. `en:fresh-vegetables`, a USDA food category, a word |
| in_group | bool | false for exclusions that beat a broader rule (potatoes are vegetables in Open Food Facts but not in WHO's fruit and veg) |
| language | text, null | for `name_keyword` only |
| priority | int | higher wins |

A food can be in several groups. For recipes, nutrition counts each ingredient's groups by weight.

## The built-in rules at launch
From WHO's healthy diet recommendations for adults: the fact sheet [Healthy diet](https://www.who.int/news-room/fact-sheets/detail/healthy-diet) of 2026-01-26, read 2026-12-26. That potatoes, sweet potatoes, cassava and other starchy roots don't count isn't on that page: it is from WHO's [fact sheet No 394](https://cdn.who.int/media/docs/default-source/healthy-diet/healthy-diet-fact-sheet-394.pdf), updated August 2018, read 2026-12-29.

| Rule | Kind | Amount |
|---|---|---|
| Salt | max, per day | < 5 g |
| Saturated fat | max, % of energy | ≤ 10 % |
| Total fat | max, % of energy | ≤ 30 % |
| Fibre | min, per day | ≥ 25 g |
| Fruit and vegetables | min, per day | ≥ 400 g |

A share of energy counts 9 kcal per gram of fat.

Left out on purpose, so the app never claims to check what its data can't:
- **Free sugars (< 10 % of energy):** food labels give only total sugars.
- **Trans fat, potassium:** not in the nutrient list (B3). Adding them is a new `nutrition_nutrient` row and a new rule.

## Later
- I4 (target helper) needs no table: it computes targets from inputs and writes `nutrition_target` rows with `origin = manual` once the user accepts.
