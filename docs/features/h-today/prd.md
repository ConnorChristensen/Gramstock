# H. Today (home screen)

Part of the [Gramstock product requirements](../../prd.md). Priority: **M** = must have at launch, **L** = later, and [re-checked before building](../../contributing/docs.md#requirements). **For** names the [personas](../../personas/README.md) a requirement serves.

## Who it's for
The first screen everyone sees: [members][member] check what's for dinner and their portion, the [organiser] sees what needs using up, and each [nutrition tracker] their own portions.

## Requirements

### H1. Today's meals and portions
**M** · For: [Organiser], [Member], [Nutrition tracker]

Today's meals and each person's portion in grams ("plate 450 g"), with a "cooked" action on a meal to cook, which opens logging it (F15). It shows no nutrition: balance is judged over the week, on the plan (F6) ([decision](../../decisions/nutrition-and-planning.md#2026-12-26-a-day-shows-rough-marks-the-week-shows-the-numbers)).

### H2. What needs attention
**M** · For: [Organiser], [Member]

Expiring soon, overdue, expired, opened products to use up, "check stock" flags, and "what can I cook now". **An opened package is one to use up once it is expiring soon, overdue or expired** (D14): its line then says how much is open. Opening already moves its date closer (D5), so listing every open package would bury the ones that matter. A "check stock" line names the food, the recipe and the date it was cooked (D11).

### H3. One tap to scan
**M** · For: [Organiser], [Member]

One tap to scan.

## Open questions
1. **Does Today show tomorrow's meals** ("Tomorrow: chili, take it out of the freezer")? Useful for thawing, but it starts to repeat the week plan.

[organiser]: ../../personas/generic/organiser.md
[member]: ../../personas/generic/member.md
[nutrition tracker]: ../../personas/generic/nutrition-tracker.md
[host]: ../../personas/generic/host.md
