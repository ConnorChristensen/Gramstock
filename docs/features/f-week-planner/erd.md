# F. Week planner: data model

Part of the [Gramstock ERD](../../erd.md). Requirements: [prd.md](prd.md). Modules: **planner** (the plan and portions), **nutrition** (automatic portions, totals, day snapshots).

## Design notes
- **The planner works without nutrition.** Its own data is entries and gram portions. With the nutrition module installed, it asks nutrition for automatic portions (F3) and totals (F6), and hands each finished day to nutrition for a snapshot (F10). Nutrition never reads the planner.
- **Three kinds of entry:** cook a recipe (a new batch), eat from an earlier planned batch (F5), or eat a food (a product, a category, or leftovers already in stock). A batch's size is computed: its portions plus the portions of later entries that eat from it (F4).
- **Portions remember where they came from:** typed by hand (locked), automatic, or the person's default (members without nutrition). Automatic portions are rewritten whenever the day changes; locked ones never are.
- **Snapshots belong to nutrition.** When a household's day ends (in its time zone), the planner sends each of that day's entries with who ate how many grams, and nutrition saves **each dish's nutrition per 100 g** plus **each person's grams**. Past days are read from snapshots, never recalculated.
- **Weights only.** Everything the plan and its snapshots store is a weight in grams (or ml for a liquid food). There are no portion counts anywhere; named portions (B7) are only a way of typing an amount and are stored as grams.
- **Past days can be corrected** (F10a): grams and who ate can change, and entries can be added or removed. A dish's saved per-100 g values never change; totals are its grams × those values.

```mermaid
erDiagram
  planner_slot ||--o{ planner_entry : "in"
  planner_entry ||--o{ planner_portion : has
  planner_entry |o--o{ planner_entry : "eaten from batch"
  recipes_recipe |o..o{ planner_entry : "cooks"
  catalog_food |o..o{ planner_entry : "serves"
  recipes_cook |o..o| planner_entry : "cooked as"
  identity_person ||..o{ planner_portion : "for"
  identity_person ||..o| planner_person_settings : "settings"
  identity_household ||..o| planner_household_settings : "settings"
  planner_entry ||..o| nutrition_snapshot_dish : "frozen as"
  nutrition_snapshot_day ||--o{ nutrition_snapshot_dish : has
  nutrition_snapshot_dish ||--o{ nutrition_snapshot_value : has
  nutrition_snapshot_dish ||--o{ nutrition_snapshot_group : has
  nutrition_snapshot_dish ||--o{ nutrition_snapshot_eaten : "eaten by"
  identity_person ||..o{ nutrition_snapshot_eaten : "ate"
```

## planner tables

### planner_slot
F1: configurable meal slots.
| Field | Type | Notes |
|---|---|---|
| id | id | |
| household_id | ref → identity.household | |
| name | text | the household's own text; the defaults (breakfast, lunch, dinner, snack) are created in the household's language (L8) |
| position | int | |
| archived_at | timestamp, null | |

### planner_entry
| Field | Type | Notes |
|---|---|---|
| id | id | |
| household_id | ref → identity.household | |
| date | date | in the household's time zone |
| slot_id | id → planner_slot | |
| position | int | order within the slot |
| kind | enum(cook, from_batch, food) | |
| recipe_id | ref → recipes.recipe, null | `kind = cook` |
| batch_entry_id | id → planner_entry, null | `kind = from_batch`: the earlier `cook` entry (F5) |
| food_id | ref → catalog.food, null | `kind = food`: a product, category or recipe output in stock |
| extra_g | decimal, null | `kind = cook`: extra to make beyond planned portions (e.g. to freeze) |
| cook_id | ref → recipes.cook, null | set when marked cooked (F8) |
| done_at | timestamp, null | `from_batch` and `food` entries marked eaten; `food` entries deduct from stock then |

Exactly one of `recipe_id`, `batch_entry_id`, `food_id` is set, matching `kind`.

### planner_portion
| Field | Type | Notes |
|---|---|---|
| household_id | ref → identity.household | |
| entry_id | id → planner_entry | |
| person_id | ref → identity.person | primary key with `entry_id` (F2) |
| grams | decimal | F3; the person's share as a weight (ml for a liquid food); never a portion count |
| origin | enum(manual, auto, default) | `manual` = locked |
| plate_weighed | bool | F11: weighed vs eyeballed |

### planner_household_settings
| Field | Type | Notes |
|---|---|---|
| household_id | ref → identity.household | primary key |
| week_start | enum(mon, tue, wed, thu, fri, sat, sun) | L4; default from the household's country |

### planner_person_settings
| Field | Type | Notes |
|---|---|---|
| household_id | ref → identity.household | |
| person_id | ref → identity.person | primary key |
| default_portion_g | decimal | members without nutrition (F3) |
| eats_by_default | bool | pre-ticks this person when a meal is added (F2) |
| rounding_step_g | decimal | default 10 g (F3) |

## nutrition tables
Saved when a household's day ends (F10). Per dish: its nutrition per 100 g. Per person: grams eaten. A person's day = Σ grams ÷ 100 × the dish's values.

### nutrition_snapshot_day
| Field | Type | Notes |
|---|---|---|
| household_id | ref → identity.household | |
| date | date | primary key with `household_id`; makes the day-end workflow repeat-safe |
| guideline_id | id → nutrition_guideline | the guideline version in force that day, so past flags stay as they were (F2) |
| saved_at | timestamp | |

### nutrition_snapshot_dish
One row per plan entry of the day.
| Field | Type | Notes |
|---|---|---|
| id | id | |
| household_id | ref → identity.household | |
| date | date | → `nutrition_snapshot_day` |
| plan_entry_id | ref → planner.entry | unique |
| label | text | the dish or food name at the time |
| weight_estimated | bool | F11: finished weight was the ingredient sum |
| has_generic | bool | F11: a category ingredient made it a range |
| excluded_to_taste | json, null | F11: names of ingredients without an amount (E1c) left out of its values |
| added_later | bool | added while correcting a past day (F10a), with the values of that moment |

### nutrition_snapshot_value
| Field | Type | Notes |
|---|---|---|
| household_id | ref → identity.household | |
| dish_id | id → nutrition_snapshot_dish | |
| nutrient_code | text → nutrition_nutrient | primary key with `dish_id` |
| min, avg, max | decimal | per 100 g of the dish; equal when exact |

A nutrient with **no row** was unknown for that dish on that day (E6), and stays unknown: totals for that day show the known part as "at least".

### nutrition_snapshot_group
Food-group content for guideline flags (F7: grams of fruit and veg).
| Field | Type | Notes |
|---|---|---|
| household_id | ref → identity.household | |
| dish_id | id → nutrition_snapshot_dish | |
| food_group_id | id → nutrition_food_group | primary key with `dish_id` |
| grams_per_100 | decimal | |

### nutrition_snapshot_eaten
| Field | Type | Notes |
|---|---|---|
| household_id | ref → identity.household | |
| dish_id | id → nutrition_snapshot_dish | |
| person_id | ref → identity.person | primary key with `dish_id` |
| grams | decimal | can be corrected later (F10a) |
| plate_weighed | bool | F11 |

## Calls between planner and nutrition
| Call | Notes |
|---|---|
| `nutrition.auto_portions(household, person, date, entries, locked portions)` → grams per entry | F3: averages for ranges, no limits; the planner rounds and stores them as `auto` |
| `nutrition.totals(household, person, dates, entries with grams)` → per nutrient either min/avg/max or "at least" with the entries missing it, target checks, guideline flags, accuracy notes | F6, F6a, F7, F11; computed live for today and the future |
| `nutrition.snapshot(household, date, entries with who ate how many grams)` | F10; run by the host's day-end workflow once the household's day has ended. Repeat-safe: a day already in `nutrition_snapshot_day` is left as it is |
| `nutrition.correct_snapshot(household, date, changes)` | F10a; the planner sends corrected grams, eaters, and added or removed entries. Added entries are valued at that moment; existing dishes' values never change |

For past days, totals read the snapshots. For a week that spans past and future, the UI combines both.

## Computed, not stored
- **Batch size** (F4): Σ portions of the `cook` entry + Σ portions of its `from_batch` entries + `extra_g`.
- **Week stock check** (F9): walk the week's entries in date and slot order, subtracting each one's needs from stock's `available` amounts.

## Events
- `planner.day.changed`: the planner recomputes automatic portions for that day.
