# C. Expiry defaults and dates

Part of the [Gramstock product requirements](../../prd.md). Priority: **M** = must have at launch, **L** = later.

## Requirements

### C1. Date types
**M**

Each food (product or category, inherited per B6) has a **date type**: **best before** (quality: past it the package is **overdue**, usually still fine, check it) or **use by** (safety: past it the package is **expired**, bin it), or **doesn't expire** (spirits, salt, sugar, honey: packages have no date and never appear in expiry lists). Overdue and expired are shown differently everywhere.

### C2. Four shelf-life defaults
**M**

Each food has four shelf-life defaults: **sealed**, **opened**, **frozen**, **after thawing**, plus whether it is usually stored frozen (e.g. frozen peas).

### C3. Defaults from a built-in shelf-life table
**M**

Defaults come **pre-filled from a built-in shelf-life table** seeded from the USDA FoodKeeper dataset (public domain, about 650 food types). Matched from the product's Open Food Facts category or the food's name, and shown for the user to confirm.

### C4. Household caution
**M**

**Household caution setting:** FoodKeeper gives ranges ("3–5 days"); the household picks **cautious** (short end), **typical** (middle) or **relaxed** (long end). It applies to all defaults that aren't overridden, and can be changed at any time.

### C5. Household overrides
**M**

The household can override any default for a product or category; overrides stick and are used for every future package it covers.

### C6. A printed date wins
**M**

A date printed on the package always wins: scanning in offers the default, and the user can type the real date instead. **Typing a printed date is fast:** digits in the locale's order without separators ("0326" or "150326"), and a month and year alone ("03/2026", common on long-life goods) means the last day of that month. Unpacking mode (D2) keeps the date entry open for the next scan.

### C7. Rough defaults for unmatched foods
**M**

Foods with no match get a default for their broad group (e.g. dairy, fresh meat, dry goods), flagged "rough default" until confirmed.

### C8. Where a default came from
**M**

Show where a default came from (FoodKeeper entry, group default, household override).

### C9. Learn defaults from use
**L**

Learn from use: if the household always types a different date for a product, offer to make it the default.

### C10. Contribute overrides
**L**

Households can opt in to contribute their overrides back to the instance's or project's table.
