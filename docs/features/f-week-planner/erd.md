# F. Week planner: data model

Part of the [Gramstock ERD](../../erd.md). Requirements: [prd.md](prd.md). Modules: **planner** (the plan and portions), **nutrition** (automatic portions, totals, day snapshots).

## Design notes
- **The planner works without nutrition.** Its own data is entries and gram portions. With the nutrition module installed, it asks nutrition for automatic portions (F3) and totals (F6), and hands each finished day to nutrition for a snapshot (F10). Nutrition never reads the planner.
- **Three kinds of entry:** cook a recipe (a new batch), eat from an earlier planned batch (F5), or eat a food (a product, a category, or leftovers already in stock). A batch's size is computed: its portions, plus the extra or the portions of the later entries that eat from it, whichever is more (F4).
- **A meal's dishes are rows of their own.** Each dish has its recipe and its cook, and each portion says which dish it is of. A cook entry holds one dish for now: people who eat different bowls have separate meals ([decision](../../decisions/nutrition-and-planning.md#2026-12-24-people-who-eat-different-bowls-have-separate-meals)). The rows leave room for one meal of several.
- **Portions remember where they came from:** typed by hand (locked), automatic, or the person's default (members without nutrition). Automatic portions are worked out when the plan is read, so they follow the recipes, the stock and the targets; the stored grams are what they last were when the meal was saved, used when the day can't be balanced or nutrition isn't installed ([decision](../../decisions/nutrition-and-planning.md#2026-12-26-automatic-portions-are-worked-out-when-the-plan-is-read)). Cooking, eating and the end of the day store the grams of that moment. Locked portions never change.
- **Skips and meal shares are the planner's,** since meal slots are. Nutrition knows nothing of slots: the planner turns them into the share of the day each person skips, the number of meals skipped, and each meal's share of the day ([F3a](prd.md#f3a-meal-shares)).
- **Snapshots belong to nutrition.** When a household's day ends (in its time zone), the planner sends each of that day's entries with who ate how many grams, and nutrition saves **each dish's nutrition per 100 g** plus the grams of **each person with nutrition on**. Past days are read from snapshots, never recalculated.
- **Exact daily values stay in the backend's answers.** A person's day follows exactly from the snapshot (grams × values per 100 g), and `totals` returns it per day. The UI shows a day's marks only and the figures per week (F6), so showing them later needs no change to storage or contract ([decision](../../decisions/nutrition-and-planning.md#2026-12-26-a-day-shows-rough-marks-the-week-shows-the-numbers)).
- **Weights only.** Everything the plan and its snapshots store is a weight in grams (or ml for a liquid food). There are no portion counts anywhere.
- **Past days can be corrected** (F10a): grams and who ate can change, and entries can be added or removed. A dish's saved per-100 g values never change; totals are its grams × those values.

```mermaid
erDiagram
  planner_slot ||--o{ planner_entry : "in"
  planner_entry ||--o{ planner_portion : has
  planner_entry ||--o{ planner_dish : "cooks"
  planner_dish |o--o{ planner_entry : "eaten from batch"
  planner_dish |o--o{ planner_portion : "of"
  recipes_recipe |o..o{ planner_dish : "made from"
  catalog_food |o..o{ planner_entry : "serves"
  recipes_cook |o..o| planner_dish : "cooked as"
  identity_person ||..o{ planner_portion : "for"
  identity_person ||..o| planner_person_settings : "settings"
  planner_slot ||--o{ planner_slot_share : "share of"
  identity_person ||..o{ planner_slot_share : "sets"
  planner_slot ||--o{ planner_skip : "skipped in"
  identity_person ||..o{ planner_skip : "skips"
  nutrition_snapshot_day ||--o{ nutrition_snapshot_person : "skipped"
  identity_household ||..o| planner_household_settings : "settings"
  identity_household ||..o| nutrition_household_settings : "settings"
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
| name | text | the household's own text; the defaults (breakfast, lunch, dinner, snack) are created in the household's language (L8) |
| position | int | |
| archived_at | timestamp, null | |

### planner_entry
| Field | Type | Notes |
|---|---|---|
| id | id | |
| date | date | in the household's time zone |
| slot_id | id → planner_slot | |
| position | int | order within the slot |
| kind | enum(cook, from_batch, food) | |
| batch_dish_id | id → planner_dish, null | `kind = from_batch`: the dish of an earlier `cook` entry (F5) |
| food_id | ref → catalog.food, null | `kind = food`: a product, category or recipe output in stock |
| done_at | timestamp, null | `from_batch` and `food` entries marked eaten, which takes their grams from stock |
| eaten_id | ref → stock's cook id, null | set with `done_at`: what stock took the grams under, and puts them back under on undo (F8a). New each time, so eating again after an undo takes again |

A `cook` entry has dishes; a `from_batch` entry has `batch_dish_id` and a `food` entry `food_id`. Entries are deleted when removed: only an uncooked entry from today on can be, and nothing outside the planner points at one.

### planner_dish
| Field | Type | Notes |
|---|---|---|
| id | id | |
| entry_id | id → planner_entry | a `cook` entry |
| recipe_id | ref → recipes.recipe | |
| extra_g | decimal, null | what to make beyond the dish's own portions; later entries eat from it first |
| cook_id | ref → recipes.cook, null | set when marked cooked (F8) |

### planner_portion
| Field | Type | Notes |
|---|---|---|
| entry_id | id → planner_entry | |
| person_id | ref → identity.person | primary key with `entry_id` (F2) |
| dish_id | id → planner_dish, null | the dish of a `cook` entry; null for the other kinds |
| grams | decimal | F3; the person's share as a weight (ml for a liquid food); never a portion count |
| origin | enum(manual, auto, default) | `manual` = locked; `auto` = worked out when read, `grams` being the last saved result; `default` = the usual portion |
| plate_weighed | bool | F11: weighed vs eyeballed; not built |

### planner_household_settings
| Field | Type | Notes |
|---|---|---|
| id | int | always 1: the instance's one household has one row |
| week_start | enum(mon, tue, wed, thu, fri, sat, sun) | L4; default from the household's country |

### planner_person_settings
| Field | Type | Notes |
|---|---|---|
| person_id | ref → identity.person | primary key |
| default_portion_g | decimal | the usual portion (F3); no row, or empty, means none |
| eats_by_default | bool | pre-ticks this person when a meal is added (F2); not built, everyone starts ticked |

Automatic portions are rounded to 10 g for everyone (F3), so the step isn't a setting.

### planner_slot_share
F3a: what share of their day a person gives each slot. A person's rows are saved as a whole and add up to 100; none means no shares. A removed slot's row stays and doesn't count, so the others are scaled when read.
| Field | Type | Notes |
|---|---|---|
| person_id | ref → identity.person | primary key with `slot_id` |
| slot_id | id → planner_slot | |
| percent | int | 0 to 100 |

### planner_skip
F2a: a meal a person eats but doesn't log.
| Field | Type | Notes |
|---|---|---|
| date | date | primary key with `slot_id` and `person_id` |
| slot_id | id → planner_slot | |
| person_id | ref → identity.person | |

A person with a portion in a slot of a day has no skip there. Every write that adds a portion deletes the skip in the same transaction.

## nutrition tables
Saved when a household's day ends (F10). Per dish: its nutrition per 100 g (per 100 ml for a food in ml). Per person: grams eaten. A person's day = Σ grams ÷ 100 × the dish's values.

The first day saved is the earliest `tracking_since` in the household ([I](../i-targets-and-guidelines/erd.md#nutrition_person_settings)), and never one before `saving_since`. Days missed while the server was off are saved when it is back.

### nutrition_household_settings
| Field | Type | Notes |
|---|---|---|
| id | int | always 1: the instance's one household has one row |
| saving_since | date | F10; the day saving was first installed, set once |

### nutrition_snapshot_day
| Field | Type | Notes |
|---|---|---|
| date | date | primary key; makes the day-end workflow repeat-safe |
| guideline_version | text | the built-in guideline's version in force that day, so past flags stay as they were (F7, F10) |
| saved_at | timestamp | |

### nutrition_snapshot_person
What a person skipped of a saved day (F2a, F10).
| Field | Type | Notes |
|---|---|---|
| date | date | → `nutrition_snapshot_day`; primary key with `person_id` |
| person_id | ref → identity.person | |
| skipped_share | decimal | 0 to 1, as their shares were that day |
| skipped_meals | int | |

### nutrition_snapshot_dish
One row per plan entry of the day.
| Field | Type | Notes |
|---|---|---|
| id | id | |
| date | date | → `nutrition_snapshot_day` |
| plan_entry_id | ref → planner.entry | unique. A meal has one dish for now; `planner_dish` leaves room for more, and then this becomes the dish |
| label | text | the dish or food name at the time |
| weight_estimated | bool | F11: finished weight was the ingredient sum |
| has_generic | bool | F11: a category ingredient made it a range |
| excluded_to_taste | json, null | F11: names of ingredients without an amount (E1c) left out of its values |
| missing | json | F6: per nutrient, the names of the foods with no value for it; empty when all is known |
| assumed_density | json, null | F11: names of ingredients counted with an assumed density (B8a) |
| added_later | bool | added while correcting a past day (F10a), with the values of that moment |

### nutrition_snapshot_value
| Field | Type | Notes |
|---|---|---|
| dish_id | id → nutrition_snapshot_dish | |
| nutrient_code | text → nutrition_nutrient | primary key with `dish_id` |
| min, avg, max | decimal | per 100 g of the dish; equal when exact |
| partial | bool | true when some of the dish has no value for this nutrient: the numbers are the known part only (E6) |

A nutrient with **no row** was wholly unknown for that dish on that day, and stays unknown. With no row or a `partial` one, totals for that day show the known part as "at least" ([decision](../../decisions/nutrition-and-planning.md#2026-12-26-the-known-part-of-a-dish-counts-in-totals-as-at-least)).

### nutrition_snapshot_group
Food-group content for guideline flags (F7: grams of fruit and veg).
| Field | Type | Notes |
|---|---|---|
| dish_id | id → nutrition_snapshot_dish | |
| food_group_id | id → nutrition_food_group | primary key with `dish_id` |
| min, avg, max | decimal | grams of the group per 100 g of the dish; equal when exact. A category holding foods in and out of the group gives a range |

`food_group_id` is the group's code (`fruit_veg`, [I](../i-targets-and-guidelines/erd.md)).

### nutrition_snapshot_eaten
Only people with nutrition on when the day is saved (A4).
| Field | Type | Notes |
|---|---|---|
| dish_id | id → nutrition_snapshot_dish | |
| person_id | ref → identity.person | primary key with `dish_id` |
| grams | decimal | can be corrected later (F10a) |
| plate_weighed | bool | F11 |

## Calls between planner and nutrition
| Call | Notes |
|---|---|
| `nutrition.auto_portions(days: person, date, skipped share, meals to size with their share, what is fixed)` → grams per meal, or why the day can't be balanced | F3: averages for ranges, no limits, rounded to 10 g; the planner asks when it reads the plan, and for a meal being added or changed (`preview_portions`), and never on its own |
| `nutrition.totals(days: person, date, skipped share and meals, entries with grams)` → per day: each nutrient's exact min/avg/max, or "at least" with the entries missing it, and the target marks; for the week: totals, target checks, guideline flags, accuracy notes | F6, F6a, F7, F11; computed live for today and the future; a day's figures are in the answer but not on screen |
| `nutrition.snapshot(date, entries with who ate how many grams, and what each person skipped)` | F10; run by the host's day-end workflow once the household's day has ended. Repeat-safe: a day already in `nutrition_snapshot_day` is left as it is |
| `nutrition.correct_snapshot(date, entries)` | F10a, and F10's forgotten meals; the host's workflow sends corrected grams, eaters, and added or removed entries. Added entries are valued at that moment; existing dishes' values never change |

For past days, totals read the snapshots. For a week that spans past and future, the planner asks for both and answers with one week, so a screen makes one call.

## Computed, not stored
- **Batch size** (F4): Σ portions of a dish + the larger of `extra_g` and Σ portions of the `from_batch` entries eating it.
- **Removed people** (A2): their portions of meals from today on that aren't done are left out when read.
- **Week stock check** (F9): walk the week's entries in date and slot order, subtracting each one's needs from stock's `available` amounts. It is a read of the recipes module (`check_meals`), which already knows how a batch expands into foods, sub-recipes included (E5, E8).

## Events
- `planner.day.changed` (subject: the date): an entry of the day was added, changed or removed, or a meal skipped or unskipped.
- `planner.settings.changed`: meal slots, week start, a usual portion or someone's meal shares.
