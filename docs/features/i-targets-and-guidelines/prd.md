# I. Targets and guidelines

Part of the [Gramstock product requirements](../../prd.md). Priority: **M** = must have at launch, **L** = later, and [re-checked before building](../../contributing/docs.md#requirements). **For** names the [personas](../../personas/README.md) a requirement serves.

## Who it's for
[Nutrition trackers][nutrition tracker] only. Households where nobody turns nutrition on never see this section.

## Requirements

### I1. Per-person targets
**M** · For: [Nutrition tracker]

Per-person targets, each optional: **kcal, protein, carbs and fat to aim for**, with a minimum for fibre and for fruit and vegetables, and limits for salt, saturated fat, total fat and sugars; all editable. An empty box means no target. Everyone sets their own, logged in, and nobody else's: an organiser who wants to track someone else makes an account for them. **A change applies from that day on**; past days keep the targets they had (F10). A skipped meal lowers a day's targets by its share (F2a, F3a) ([decision](../../decisions/nutrition-and-planning.md#2026-12-26-what-a-target-can-be-and-who-sets-it)).

**Each person also sets how close counts** for the marks on the plan (F6): on target within 10 %, close within 20 %, unless they change it. Both are whole percentages from 1 to 99, and close must be wider than on target; anything else is refused. One pair covers energy, protein, carbs and fat, above and below. A person's days and weeks are marked by their own percentages, whoever is looking. **A change applies to every day shown, past ones too:** it changes how a day is marked, not what the person aimed for. It also sets how much may be missing from a day that automatic portions still balance (F3). It doesn't affect the guideline's flags (F7) ([decision](../../decisions/nutrition-and-planning.md#2026-12-26-when-a-day-is-on-target-close-or-off-its-incomplete-days-are-superseded-by-bounds-for-missing-values)).

### I2. One built-in guideline: WHO
**M** · For: [Nutrition tracker]

**One built-in guideline for everyone: the WHO's healthy diet recommendations** for adults, rather than a different one per country. It fills each person's limits and food-group minimum, which then stay editable. It covers only rules the app's data can check: salt, saturated fat and total fat (both as a share of energy), fibre, and grams of fruit and vegetables. **It has no sugar rule** while food data gives only total sugars (WHO limits free sugars); sugars are shown as a number, and a person can set a limit on total sugars themselves (I1). kcal, protein, carbohydrate and fat targets are each person's own (I1), not the guideline's. The values are for adults; the app says so.

### I3. Food groups
**M** · For: [Organiser], [Nutrition tracker]

Food groups come from the built-in guideline: at launch only fruit and vegetables, which by WHO's definition excludes potatoes and other starchy roots. **A food counts when it is in the household's Fruit or Vegetable category (B20), at any depth,** and in no other way: there is no setting on a food, nothing is guessed from a food's name or source, and a food in neither counts as none. A recipe's dish counts by its ingredients, whatever categories it is in. A category holding foods in and out of the two counts as a range over them ([decision](../../decisions/nutrition-and-planning.md#2026-12-29-fruit-and-vegetables-are-what-is-in-their-two-categories)).

### I4. Target helper
**L** (re-check before building) · For: [Nutrition tracker]

A target helper (estimate kcal/macros from goal, weight, activity).

[organiser]: ../../personas/generic/organiser.md
[member]: ../../personas/generic/member.md
[nutrition tracker]: ../../personas/generic/nutrition-tracker.md
[host]: ../../personas/generic/host.md
