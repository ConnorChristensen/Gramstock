# C. Expiry defaults and dates

Part of the [Gramstock product requirements](../../prd.md). Priority: **M** = must have at launch, **L** = later, and [re-checked before building](../../contributing/docs.md#requirements). **For** names the [personas](../../personas/README.md) a requirement serves.

## Who it's for
The [organiser], who would otherwise type a date for most purchases (4 of every 5 in the author's Grocy); shelf lives typed once and picked for each product, and fast date entry, remove most of that chore. [Members][member] rely on overdue and expired being told apart when they decide whether to eat or bin something.

## Requirements

### C1. Date types
**M** · For: [Organiser], [Member]

Every product has a **date type**: **best before** (quality: past it the package is **overdue**, usually still fine, check it), **use by** (safety: past it the package is **expired**, bin it) or **doesn't expire** (spirits, salt, sugar, honey: packages have no date and never appear in expiry lists). Overdue and expired are shown differently everywhere. It comes with what the product picks (C2).

### C2. A product picks its shelf life
**M** · For: [Organiser]

**A shelf life has a name and holds everything about how a food keeps** ([decision](../../decisions/stock.md#2026-12-28-a-product-picks-one-named-shelf-life)): the date type, best before or use by; how long it lasts **sealed**, **opened**, **frozen** and **after thawing**, each of which can be left empty; and whether the food is usually stored frozen (e.g. frozen peas). Two can't share a name, ignoring case and extra spaces.

**Each product picks one of these,** on its form:
- **a shelf life** the household has made, found by typing, with its values shown beside its name;
- **doesn't expire;**
- **ask for the date each time,** with best before or use by. Opening, freezing or thawing then leaves the date as it is;
- **custom:** the same values as a shelf life, without a name and for this product only. One tap saves them as a named shelf life, for others to use.

Where the picked shelf life has nothing for sealed, a scan asks for the date (D1); where it has nothing for another state, the date stays as it is (D5, D6). **Categories have no dates or shelf life.** *Example:* a can of green beans and a bag of fresh ones are both in "Green beans", and the can picks "Canned goods" while the bag picks "Fresh vegetables".

### C2a. A new product's shelf life is suggested
**M** · For: [Organiser]

A new product's form starts with a pick, and says where it is from:
1. **From Open Food Facts' categories** ([decision](../../decisions/stock.md#2026-12-28-open-food-facts-categories-suggest-a-shelf-life)): what most of the household's products with like categories there have picked ("Like your other canned vegetables"). Open Food Facts has no shelf lives itself.
2. **Otherwise from the household's own:** what most of the products directly in its categories have picked ("Most of Yoghurt uses this").

A custom pick is never suggested. With none to go by, or a tie, it starts at asking for the date each time, best before. The suggestion follows the product's categories only until the person picks one or saves: after that, a change of category changes nothing. A product made where only its name is asked (B16) asks for the date each time, best before, until its form is opened.

### C2b. One editor for shelf lives
**M** · For: [Organiser]

A shelf life is made, edited and deleted in **one editor, opened from two places:** a product's form, where typing a name that doesn't exist yet makes one, and a **list of all shelf lives in the settings,** which shows how many products use each, so unused ones can be tidied away. Any value can stay empty, and the editor points to the package for how long the food keeps once opened. Before an edit is saved it says how many products use the shelf life, since it applies to all of them, and offers to save it as a new one for this product alone. **Deleting one that products use asks what they should use instead.** Packages keep the dates they have.

### C5. No built-in values
**M** · For: [Organiser]

There are no built-in shelf lives ([decision](../../decisions/stock.md#2026-12-28-there-is-no-built-in-shelf-life-table)): the household types its own, from the package or from experience, and they are used for every future package of the products that pick them.

### C6. A printed date wins
**M** · For: [Organiser], [Member]

A date printed on the package always wins over a default: the user types it when adding by hand, and where scanning in asks for something (D1). A scan that needs nothing typed uses the default without asking. **Typing a printed date is fast:** digits in the household's date order without separators ("150326" for day, month and 2-digit year, in the order set on the settings page: day-month-year, the default, or month-day-year), and a month and year alone ("03/2026", common on long-life goods) means the last day of that month. The date box says which format it expects (DDMMYY or MMDDYY) and shows how the typed digits were read; a date that does not exist is explained and blocks adding. Unpacking mode (D2) keeps the date entry open for the next scan.

### C9. Learn defaults from use
**L** (re-check before building) · For: [Organiser]

Learn from use: if the household always types a different date for a product, offer to make it the default, as a shelf life for that product or for every product with the same one.

## Open questions
- **How alike must Open Food Facts' categories be for a suggestion (C2a)?** Too loose, and "plant-based foods" gives fresh beans the can's shelf life. To settle with the household's real products.

[organiser]: ../../personas/generic/organiser.md
[member]: ../../personas/generic/member.md
[nutrition tracker]: ../../personas/generic/nutrition-tracker.md
[host]: ../../personas/generic/host.md
