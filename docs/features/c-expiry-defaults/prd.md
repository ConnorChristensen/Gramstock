# C. Expiry defaults and dates

Part of the [Gramstock product requirements](../../prd.md). Priority: **M** = must have at launch, **L** = later, and [re-checked before building](../../contributing/docs.md#requirements). **For** names the [personas](../../personas/README.md) a requirement serves.

## Who it's for
The [organiser], who would otherwise type a date for most purchases (4 of every 5 in the author's Grocy); shelf lives typed once and picked for each product, and fast date entry, remove most of that chore. [Members][member] rely on overdue and expired being told apart when they decide whether to eat or bin something.

## Requirements

### C1. Date types
**M** · For: [Organiser], [Member]

Every product has a **date type**: **best before** (quality: past it the package is **overdue**: check it), **use by** (safety: past it the package is **expired**, bin it) or **doesn't expire** (spirits, salt, sugar, honey: packages have no date and never appear in expiry lists). Overdue and expired are shown differently everywhere. It comes with what the product picks (C2).

### C2. A product picks its shelf life
**M** · For: [Organiser]

**A shelf life has a name and holds everything about how a food keeps** ([decision](../../decisions/stock.md#2026-12-28-a-product-picks-one-named-shelf-life)): the date type (C1); how long it lasts **sealed**, **opened**, **frozen** and **after thawing**; and whether the food is usually stored frozen (e.g. frozen peas). Each length is in days, months or years, and is shown as it was typed ([decision](../../decisions/stock.md#2026-12-28-a-shelf-lifes-lengths-keep-the-unit-they-were-typed-in)). One that doesn't expire has no lengths, and any other has at least one. **No two can share a name,** ignoring case and extra spaces, **or have the same values** ([decision](../../decisions/stock.md#2026-12-28-never-expires-is-a-shelf-life-too-and-no-two-are-the-same)).

**Each product picks one of these,** on its form:
- **a shelf life** the household has made, from a list searched by typing its name, which shows each one's values under it;
- **ask for the date each time,** with best before or use by. Opening, freezing or thawing then leaves the date as it is;
- **values of its own:** the same as a shelf life's, without a name and for this product only. They can be given a name there, which makes them a shelf life for others to use. If a shelf life already has these values, the form offers that one instead.

Where the picked shelf life has nothing for sealed, a scan asks for the date (D1); where it has nothing for another state, the date stays as it is (D5, D6). **Categories have no dates or shelf life.** *Example:* a can of green beans and a bag of fresh ones are both in "Green beans", and the can picks "Canned goods" while the bag picks "Fresh vegetables".

### C2a. A new product's shelf life is suggested
**M** · For: [Organiser]

A new product's form starts with a pick, and says where it is from:
1. **From Open Food Facts' categories** ([decision](../../decisions/stock.md#2026-12-28-open-food-facts-categories-suggest-a-shelf-life)): what most of the household's products with **the same narrowest category** there have picked ([decision](../../decisions/stock.md#2026-12-28-only-the-narrowest-open-food-facts-category-counts)). The line names them, the first two and how many more ("Like Chickpeas, Red beans and 3 others"). Open Food Facts has no shelf lives itself.
2. **Otherwise from the household's own:** what most of the products directly in its categories have picked ("Most of Yoghurt uses this").

A product's own values are never suggested, and no source outside the household gives any (C5). With none to go by, or a tie, it starts at asking for the date each time, best before. The suggestion follows the product's categories only until the person picks one or saves: after that, a change of category changes nothing. A product made where only its name is asked (B16) asks for the date each time, best before, until its form is opened.

### C2b. One editor for shelf lives
**M** · For: [Organiser]

Shelf lives are made, edited and deleted on **a page of their own, opened from the food list** and linked from a product's form. It shows how many products use each, so unused ones can be tidied away. The editor lists the products that use the shelf life, since an edit applies to all of them. **Deleting one that products use asks what they should use instead:** another shelf life, the same values as each product's own, or asking for the date each time, with the date type they had (best before if they didn't expire). Packages keep the dates they have.

### C5. No built-in values
**M** · For: [Organiser]

There are no built-in shelf lives ([decision](../../decisions/stock.md#2026-12-28-there-is-no-built-in-shelf-life-table)): the household types its own, from the package or from experience, and they are used for every future package of the products that pick them. Typical values to start from may come later (C12).

### C6. A printed date wins
**M** · For: [Organiser], [Member]

A date printed on the package always wins over a default: the user types it when adding by hand, and where scanning in asks for something (D1). A scan that needs nothing typed uses the default without asking. **Typing a printed date is fast:** digits in the household's date order without separators ("150326" for day, month and 2-digit year, in the order set on the settings page: day-month-year, the default, or month-day-year), and a month and year alone ("03/2026", common on long-life goods) means the last day of that month. The date box says which format it expects (DDMMYY or MMDDYY) and shows how the typed digits were read; a date that does not exist is explained and blocks adding. Unpacking mode (D2) keeps the date entry open for the next scan.

### C9. Learn defaults from use
**L** (re-check before building) · For: [Organiser]

Learn from use: if the household always types a different date for a product, offer to make it the default, as a shelf life for that product or for every product with the same one.

### C11. An estimated date is never a promise that food is safe
**M** · For: [Organiser], [Member]

**Gramstock keeps track of dates; it can't tell whether food is safe to eat** ([decision](../../decisions/stock.md#2026-12-28-gramstock-estimates-dates-and-never-says-food-is-safe)).
- **A date the app worked out is marked "estimated"** wherever it is shown, so it isn't taken for the one on the package. A typed date isn't marked.
- **No text says that food is safe, fine or still good,** in any language, whatever its date. A passed use-by date says to bin it; a passed best-before date says to check it. Food in date gets no verdict.
- **A short notice** is shown at first run (J1), in the shelf-life editor, and in the settings under "About food dates": *"Estimated dates come from the shelf lives chosen in this household, not from the package. They are a reminder, not a check that food is safe. Food can go bad before its date. Follow the date and the storage advice on the package, and when in doubt, throw it out."* It is information, not something to agree to.

### C12. Look up typical values
**L** (re-check before building) · For: [Organiser]

In the shelf-life editor, look up a food in a published source, such as USDA FoodKeeper, and copy values from it. **It isn't built or switched on before all of these hold:**
- C11 is built.
- Each value shows its source, the source's date and its full range, and says that advice differs between countries. A range starts at its shortest end.
- **Nothing is filled in by itself:** the person copies each value, and it is then the household's own.
- Values from an AI model are never offered.
- A lawyer has looked at the feature and its texts (see Open questions).

## Open questions
- **What does the law ask of an app that estimates food dates?** To be answered by a lawyer before C12, and before Gramstock is sold or hosted for others. What is known so far is in the [decision](../../decisions/stock.md#2026-12-28-gramstock-estimates-dates-and-never-says-food-is-safe).

[organiser]: ../../personas/generic/organiser.md
[member]: ../../personas/generic/member.md
[nutrition tracker]: ../../personas/generic/nutrition-tracker.md
[host]: ../../personas/generic/host.md
