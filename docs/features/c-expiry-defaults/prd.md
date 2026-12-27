# C. Expiry defaults and dates

Part of the [Gramstock product requirements](../../prd.md). Priority: **M** = must have at launch, **L** = later, and [re-checked before building](../../contributing/docs.md#requirements). **For** names the [personas](../../personas/README.md) a requirement serves.

## Who it's for
The [organiser], who would otherwise type a date for most purchases (4 of every 5 in the author's Grocy); defaults and fast date entry remove that chore. [Members][member] rely on overdue and expired being told apart when they decide whether to eat or bin something.

## Requirements

### C1. Date types
**M** · For: [Organiser], [Member]

Each **category** has a **date type**: **best before** (quality: past it the package is **overdue**, usually still fine, check it), **use by** (safety: past it the package is **expired**, bin it) or **doesn't expire** (spirits, salt, sugar, honey: packages have no date and never appear in expiry lists). Overdue and expired are shown differently everywhere. A new category starts as best before, and one nobody has set counts as best before.

**A category's date type passes down to every product inside it, at any depth** ([decision](../../decisions/stock.md#2026-12-27-dates-and-shelf-life-belong-to-categories)); a product has none of its own. A category can leave it **not set**, which is how a new one starts. **A category's value overrules that of a category it is inside.** Where categories that don't overrule each other disagree, **use by** wins over best before, and either over doesn't expire ([decision](../../decisions/stock.md#2026-12-27-where-categories-disagree-the-strictest-wins)). A product that gets none counts as best before. *Example:* "Chocolate" is best before and "Baking" use by; a bar in "Dark chocolate", which sits in both and sets nothing, is use by. Setting "Dark chocolate" to best before overrules both.

### C2. Four shelf-life defaults
**M** · For: [Organiser]

Each category has four shelf-life defaults: **sealed**, **opened**, **frozen**, **after thawing**, plus whether its food is usually stored frozen (e.g. frozen peas). They pass down like the date type, **each of the five on its own:** a category's value overrules that of a category it is inside, and of those left the **strictest** counts: the shortest shelf life, and not frozen over frozen. A shelf life that no category sets stays unset, so a scan asks for the date (sealed, D1) or the date stays as it is (D5, D6).

### C3. Defaults from a built-in shelf-life table
**M** · For: [Organiser]

Defaults come **pre-filled from a built-in shelf-life table** seeded from the USDA FoodKeeper dataset (public domain, about 650 food types). They fill the category with the product's name (B2a), matched from the product's Open Food Facts category or its name, and are shown for the user to confirm.

### C4. Household caution
**M** · For: [Organiser]

**Household caution setting:** FoodKeeper gives ranges ("3–5 days"); the household picks **cautious** (short end), **typical** (middle) or **relaxed** (long end). It applies to all defaults that aren't overridden, and can be changed at any time.

### C5. Household overrides
**M** · For: [Organiser]

The household can override any default for a category; overrides stick and are used for every future package of the products inside, unless a category nearer them says otherwise. A product that needs its own is set on the category with its name (B2a).

### C6. A printed date wins
**M** · For: [Organiser], [Member]

A date printed on the package always wins over a default: the user types it when adding by hand, and where scanning in asks for something (D1). A scan that needs nothing typed uses the default without asking. **Typing a printed date is fast:** digits in the household's date order without separators ("150326" for day, month and 2-digit year, in the order set on the settings page: day-month-year, the default, or month-day-year), and a month and year alone ("03/2026", common on long-life goods) means the last day of that month. The date box says which format it expects (DDMMYY or MMDDYY) and shows how the typed digits were read; a date that does not exist is explained and blocks adding. Unpacking mode (D2) keeps the date entry open for the next scan.

### C7. Rough defaults for unmatched foods
**M** · For: [Organiser]

Foods with no match get, in the same category, a default for their broad group (e.g. dairy, fresh meat, dry goods), flagged "rough default" until confirmed.

### C8. Where a default came from
**M** · For: [Organiser]

Show where a default came from (FoodKeeper entry, group default, household override).

### C9. Learn defaults from use
**L** (re-check before building) · For: [Organiser]

Learn from use: if the household always types a different date for a product, offer to make it the default, on the category with its name.

### C10. Contribute overrides
**L** (re-check before building) · For: [Organiser]

Households can opt in to contribute their overrides back to the project's shelf-life table.

[organiser]: ../../personas/generic/organiser.md
[member]: ../../personas/generic/member.md
[nutrition tracker]: ../../personas/generic/nutrition-tracker.md
[host]: ../../personas/generic/host.md
