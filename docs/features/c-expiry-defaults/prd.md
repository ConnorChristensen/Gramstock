# C. Expiry defaults and dates

Part of the [Gramstock product requirements](../../prd.md). Priority: **M** = must have at launch, **L** = later, and [re-checked before building](../../contributing/docs.md#requirements). **For** names the [personas](../../personas/README.md) a requirement serves.

## Who it's for
The [organiser], who would otherwise type a date for most purchases (4 of every 5 in the author's Grocy); defaults and fast date entry remove that chore. [Members][member] rely on overdue and expired being told apart when they decide whether to eat or bin something.

## Requirements

### C1. Date types
**M** · For: [Organiser], [Member]

Each food (product or category, inherited per B6) has a **date type**: **best before** (quality: past it the package is **overdue**, usually still fine, check it) or **use by** (safety: past it the package is **expired**, bin it), or **doesn't expire** (spirits, salt, sugar, honey: packages have no date and never appear in expiry lists). Overdue and expired are shown differently everywhere.

### C2. Four shelf-life defaults
**M** · For: [Organiser]

Each food has four shelf-life defaults: **sealed**, **opened**, **frozen**, **after thawing**, plus whether it is usually stored frozen (e.g. frozen peas).

### C3. Defaults from a built-in shelf-life table
**M** · For: [Organiser]

Defaults come **pre-filled from a built-in shelf-life table** seeded from the USDA FoodKeeper dataset (public domain, about 650 food types). Matched from the product's Open Food Facts category or the food's name, and shown for the user to confirm.

### C4. Household caution
**M** · For: [Organiser]

**Household caution setting:** FoodKeeper gives ranges ("3–5 days"); the household picks **cautious** (short end), **typical** (middle) or **relaxed** (long end). It applies to all defaults that aren't overridden, and can be changed at any time.

### C5. Household overrides
**M** · For: [Organiser]

The household can override any default for a product or category; overrides stick and are used for every future package it covers.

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

[organiser]: ../../personas/generic/organiser.md
[member]: ../../personas/generic/member.md
[nutrition tracker]: ../../personas/generic/nutrition-tracker.md
[host]: ../../personas/generic/host.md
