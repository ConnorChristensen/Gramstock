# K. AI helpers (optional, suggestion-only)

Part of the [Gramstock product requirements](../../prd.md). Priority: **M** = must have at launch, **L** = later, and [re-checked before building](../../contributing/docs.md#requirements). **For** names the [personas](../../personas/README.md) a requirement serves.

Rules for every AI feature:
- Off by default. The host chooses a provider (local or hosted) and the household turns it on.
- AI output is always a **suggestion** that the user accepts or dismisses. It never writes to stock, the plan or recipes by itself.
- Everything AI can suggest is also possible by hand.

## Who it's for
Optional extras, mostly for the [organiser]: planning, stock upkeep and matching foods. [Nutrition trackers][nutrition tracker] benefit from balancing the week. The [host] chooses whether an AI provider is available at all.

## Requirements

### K1. Balance my week
**L** (re-check before building) · For: [Organiser], [Nutrition tracker]

Suggest recipes (from the household's own recipes first, optionally new ones) that fill a person's gaps against their targets and guideline, using what's in stock.

### K2. Inventory helper
**L** (re-check before building) · For: [Organiser]

Point out likely drift ("rice has had no scan-out in 3 months"), suggest meals that use opened, overdue or expiring products, propose which categories an unknown product belongs in, and its shelf life. All shown as suggestions.

### K3. In-app help
**L** (re-check before building) · For: [Organiser], [Member]

Answer "how do I…" questions about the app, grounded in its own help pages.

### K4. Suggest a match
**L** (re-check before building) · For: [Organiser]

Suggest which foods to put in the Fruit or Vegetable category (B20); nothing counts until it is put there (I3).

### K5. Put the data right
**L** (re-check before building) · For: [Organiser]

Read the errors of the last 30 days (J11) together with what the app already knows is incomplete or in doubt (data gaps B11, settings in conflict B6, shortfalls D11), and suggest **what the user should do** so that foods are labelled and connected properly and the data matches reality: "Test Rice was scanned out 3 times with none in stock: add the packages you have", "Test Chili was cooked twice without enough onions in stock: check the shelf". Each suggestion says what it is based on. One the app can carry out is done on acceptance; one that needs a person (look in the cupboard, scan a package out) is a task to tick off. Bugs aren't turned into suggestions: the household can't fix them.

## Open questions
1. **Should unknown barcodes be kept for 30 days too (K5)?** Scanning one isn't an error, and `stock_unknown_scan` may be emptied after an hour (D16), yet one scanned often and never added is a clear sign of a missing product.
2. **What may a hosted AI provider see (K5)?** Errors name foods and what was done with them, and with a hosted provider they would leave the household's server.

[organiser]: ../../personas/generic/organiser.md
[member]: ../../personas/generic/member.md
[nutrition tracker]: ../../personas/generic/nutrition-tracker.md
[host]: ../../personas/generic/host.md
