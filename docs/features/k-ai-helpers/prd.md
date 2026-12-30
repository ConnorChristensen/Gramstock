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

### K6. Suggest foods for a pasted recipe
**M** · For: [Organiser]

A pasted ingredient line whose food isn't found by its name (E9a) can get a suggested one. It is the "Suggest foods" button of the recipe editor, which works without AI too ([E9a](../e-recipes-and-nutrition/prd.md)): with AI on, the lines still left are sent to the provider.

- AI chooses a food the household already has, or none. It gives no amount and creates no food. An empty line is better than a wrong food.
- For each line it returns the ingredient's plain name, with spelling and synonyms put right, and a lowest-level category from the list it was sent, or none. A food found by the name, among all the household's foods, wins over the category. So a parent category such as flour, or a product, is reached without being sent.
- A lowest-level category is one with no other category inside it, other than Fruit and Vegetable (B20).
- **What is sent:** the pasted text of the lines still without a food, the names of the lowest-level categories, and fixed instructions. Never products, brands, stock, dates, parent categories, IDs, the recipe's name or steps, people, or the household's name, language or country. The category names still say something about a household's diet, and the provider sees the server's address and account.
- Beside the button, "What will be sent" shows the exact lines and category names.
- What was sent and answered is neither stored nor logged.
- A line with no suggestion says so. If the provider can't be reached, is busy, declines, or answers something else than asked, what was found by name stays and a message says what happened; an answer that isn't as asked is not used at all.
- The household turns AI on in Settings, which names the provider and model, and says what is sent and how long the provider keeps it.

## Open questions
1. **Should unknown barcodes be kept for 30 days too (K5)?** Scanning one isn't an error, and `stock_unknown_scan` may be emptied after an hour (D16), yet one scanned often and never added is a clear sign of a missing product.
2. **What may a hosted AI provider see (K5)?** K6 lists what it sends; K5 is undecided. Errors name foods and what was done with them, and with a hosted provider they would leave the household's server.

[organiser]: ../../personas/generic/organiser.md
[member]: ../../personas/generic/member.md
[nutrition tracker]: ../../personas/generic/nutrition-tracker.md
[host]: ../../personas/generic/host.md
