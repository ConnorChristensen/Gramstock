# C. Expiry defaults and dates

Part of the [Gramstock product requirements](../../prd.md). Priority: **M** = must have at launch, **L** = later, and [re-checked before building](../../contributing/docs.md#requirements). **For** names the [personas](../../personas/README.md) a requirement serves.

## Who it's for
The [organiser], who would otherwise type a date for most purchases (4 of every 5 in the author's Grocy); defaults and fast date entry remove that chore. [Members][member] rely on overdue and expired being told apart when they decide whether to eat or bin something.

## Requirements

### C1. Date types
**M** · For: [Organiser], [Member]

Each **category** has a **date type**: **best before** (quality: past it the package is **overdue**, usually still fine, check it), **use by** (safety: past it the package is **expired**, bin it) or **doesn't expire** (spirits, salt, sugar, honey: packages have no date and never appear in expiry lists). Overdue and expired are shown differently everywhere. A new category starts as best before, and one nobody has set counts as best before.

**A product takes its date type from the categories directly above it** ([decision](../../decisions/stock.md#2026-12-27-dates-and-shelf-life-belong-to-categories)): not from higher up, and it has none of its own. Where they disagree, **use by** wins over best before, and either over doesn't expire ([decision](../../decisions/stock.md#2026-12-27-where-categories-disagree-the-strictest-wins)). A product in no category counts as best before. *Example:* "Chocolate" sets nothing for a bar in "Dark chocolate".

### C2. Four shelf-life defaults
**M** · For: [Organiser]

Each category has four shelf-life defaults: **sealed**, **opened**, **frozen**, **after thawing**, plus whether its food is usually stored frozen (e.g. frozen peas). Like the date type, they apply to the products directly inside. **Each of the four is taken on its own:** where several categories set it, the **shortest** counts. One that none sets stays unset, so a scan asks for the date (sealed, D1) or the date stays as it is (D5, D6). A product is usually frozen only if every category directly above it says so.

### C3. Defaults from a built-in shelf-life table
**M** · For: [Organiser]

Defaults come **pre-filled from a built-in shelf-life table** seeded from the USDA FoodKeeper dataset (public domain, about 650 food types). Matched from the product's Open Food Facts category or the food's name, and shown for the user to confirm.

### C4. Household caution
**M** · For: [Organiser]

**Household caution setting:** FoodKeeper gives ranges ("3–5 days"); the household picks **cautious** (short end), **typical** (middle) or **relaxed** (long end). It applies to all defaults that aren't overridden, and can be changed at any time.

### C5. Household overrides
**M** · For: [Organiser]

The household can override any default for a category; overrides stick and are used for every future package of the products directly inside. A product that needs its own goes in a narrower category.

### C6. A printed date wins
**M** · For: [Organiser], [Member]

A date printed on the package always wins over a default: the user types it when adding by hand, and where scanning in asks for something (D1). A scan that needs nothing typed uses the default without asking. **Typing a printed date is fast:** digits in the household's date order without separators ("150326" for day, month and 2-digit year, in the order set on the settings page: day-month-year, the default, or month-day-year), and a month and year alone ("03/2026", common on long-life goods) means the last day of that month. The date box says which format it expects (DDMMYY or MMDDYY) and shows how the typed digits were read; a date that does not exist is explained and blocks adding. Unpacking mode (D2) keeps the date entry open for the next scan.

### C7. Rough defaults for unmatched foods
**M** · For: [Organiser]

Foods with no match get a default for their broad group (e.g. dairy, fresh meat, dry goods), flagged "rough default" until confirmed.

### C8. Where a default came from
**M** · For: [Organiser]

Show where a default came from (FoodKeeper entry, group default, household override).

### C9. Learn defaults from use
**L** (re-check before building) · For: [Organiser]

Learn from use: if the household always types a different date for a product, offer to make it the default.

### C10. Contribute overrides
**L** (re-check before building) · For: [Organiser]

Households can opt in to contribute their overrides back to the project's shelf-life table.

## Open questions
1. **Which category does the built-in table fill in?** C3 matches a product's Open Food Facts category or a food's name, C7 gives a food with no match its broad group's default, and C9 learns a product's default, while shelf lives are set on categories (C2). To settle before the table is built.

[organiser]: ../../personas/generic/organiser.md
[member]: ../../personas/generic/member.md
[nutrition tracker]: ../../personas/generic/nutrition-tracker.md
[host]: ../../personas/generic/host.md
