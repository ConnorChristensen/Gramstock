# I. Targets and guidelines: data model

Part of the [Gramstock ERD](../../erd.md). Requirements: [prd.md](prd.md). Module: **nutrition**.

## Design notes
- **Nutrition on/off is per person and lives here** (A4), not in identity.
- **One built-in guideline: WHO's healthy diet recommendations** (I2), shipped as data from the repo's `data/` folder with a version, each rule citing its WHO source. Its rules fill each person's targets and flags when nutrition is switched on; after that the person's own rows are what count, and editing them doesn't touch the guideline.
- **Food groups belong to the guideline** and are tagged per household on products or categories (I3), **pre-filled from built-in match rules** and confirmed later. In the author's current system none of 197 guessed food groups was ever confirmed by hand, so the flags must work from good guesses that are clearly marked. A tag on a category flows down the tree (B6), with setting key `nutrition.food_group`.
- **Targets are rows, not columns**, one per nutrient and kind, so new nutrients need no schema change.
- **Targets have a start date.** Changing a target adds a row valid from that day instead of overwriting, so each past day is judged against the targets of that day (F10) and trends can show when targets changed.
- **Food groups are separate from categories.** They're nutrition's concept, tagged onto catalog foods; making them categories would put guideline ideas into the user's own category tree and into the catalog, which must stay usable without nutrition.
- **Weights only:** food-group rules are in grams ("400 g of fruit and veg a day"), never in portion counts.

```mermaid
erDiagram
  identity_person ||..o| nutrition_person_settings : "settings"
  identity_person ||..o{ nutrition_target : "has"
  nutrition_nutrient ||--o{ nutrition_target : "for"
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
| household_id | ref → identity.household | |
| person_id | ref → identity.person | primary key |
| tracking | bool | A4; off by default |
| energy_unit | enum(kcal, kJ) | L5; display only, values stay in kcal; default from the household's country |
| private | bool | later (A8): hide targets and totals from the rest of the household |

### nutrition_target
I1.
| Field | Type | Notes |
|---|---|---|
| id | id | |
| household_id | ref → identity.household | |
| person_id | ref → identity.person | |
| nutrient_code | text → nutrition_nutrient | |
| kind | enum(target, min, max) | kcal and macros are targets; fibre is a min; sugar, saturated fat and salt are maxima |
| amount | decimal | per day, in the nutrient's unit |
| origin | enum(guideline, manual) | |
| valid_from | date | the first day this value applies; a change adds a new row |

Unique: `person_id` + `nutrient_code` + `kind` + `valid_from`. The target for a day is the row with the latest `valid_from` on or before it.

### nutrition_guideline
Built-in, instance-wide.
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
| Field | Type | Notes |
|---|---|---|
| household_id | ref → identity.household | |
| food_id | ref → catalog.food | product or category; primary key with `food_group_id` |
| food_group_id | id → nutrition_food_group | |
| in_group | bool | false = the household removed a pre-filled tag; a later match doesn't bring it back |
| origin | enum(match, household) | I3 |
| confirmed | bool | false for a match until the household confirms it |
| match_id | id → nutrition_food_group_match, null | the rule that pre-filled it, shown to the user |

### nutrition_food_group_match
Built-in, instance-wide rules for pre-filling tags (I3), shipped in `data/` with the guideline.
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
From WHO's healthy diet recommendations for adults. Values to be confirmed against the WHO source documents when the data is built.

| Rule | Kind | Amount |
|---|---|---|
| Salt | max, per day | < 5 g |
| Saturated fat | max, % of energy | < 10 % |
| Total fat | max, % of energy | < 30 % |
| Fibre | min, per day | ≥ 25 g |
| Fruit and vegetables | min, per day | ≥ 400 g |

Left out on purpose, so the app never claims to check what its data can't:
- **Free sugars (< 10 % of energy):** food labels give only total sugars.
- **Trans fat, potassium:** not in the nutrient list (B3). Adding them is a new `nutrition_nutrient` row and a new rule.

## Later
- I4 (target helper) needs no table: it computes targets from inputs and writes `nutrition_target` rows with `origin = manual` once the user accepts.
