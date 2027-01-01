# K. AI helpers (optional, suggestion-only)

Part of the [Gramstock product requirements](../../prd.md). Priority: **M** = must have at launch, **L** = later, and [re-checked before building](../../contributing/docs.md#requirements). **For** names the [personas](../../personas/README.md) a requirement serves.

Rules for every AI feature:
- Off by default. The host chooses a provider (local or hosted) and the household turns it on.
- AI output is always a **suggestion** that the user accepts or dismisses. It never writes to stock, the plan or recipes by itself.
- Everything AI can suggest is also possible by hand.

## Who it's for
Optional extras, mostly for the [organiser]: importing recipes, planning and stock upkeep. [Nutrition trackers][nutrition tracker] benefit from balancing the week. The [host] chooses whether an AI provider is available at all.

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

### K7. Import a recipe with AI
**M** · For: [Organiser]

**Give a link or any text, and get the whole recipe back converted,** in one go: its name, type, steps, and ingredients in g or ml with the household's own categories. AI fills in the ordinary recipe form; the person looks it over and saves it. Without AI, a recipe is pasted (E9a) or typed.

- **Nothing is saved until the person saves the form.** While AI works, the screen says so and can be stopped.
- **Every line keeps its original** under it, and so does a step whose text changed. The link or text is kept, never changed.
- **Amounts are in the category's own measure.** A cup is 240 ml. Oven temperatures become °C rounded to 10, and a food's core temperature is exact (165 °F is 74 °C, never 70). "To taste" becomes a small amount with that note.
- **A step's text doesn't say how much of an ingredient goes in** ("Add the flour", not "Add 250 g flour"): the amounts beside it do, and only they are scaled (E7). An amount that only a step gives becomes an ingredient line. Temperatures, times, lengths and the size of one piece stay, as scaling doesn't change them ([decision](../../decisions/product.md#2026-12-31-a-step-imported-with-ai-holds-no-ingredient-amounts)).
- **A line goes to a category the household has.** Only where none fits is a new one proposed, which the form says, and which is made when the recipe is saved. Its name is first looked for among all the household's foods. A match in the other measure is used with its amount left empty.
- **The saved recipe is converted but not verified,** and is marked "Not verified" in the list and on its page until someone finishes the Convert page (E9c). Until then it is planned, checked against stock and calculated as any other recipe, its finished weight estimated (E3).
- **The provider opens the link, not the host.** A page it can't open or read (a dead link, one that needs JavaScript, one that refuses robots) offers "Paste the text instead".
- **What is sent:** the link or the text, the names of the household's categories with their measure (g or ml), other than Fruit and Vegetable (B20), and fixed instructions. Never products, brands, stock, dates, people, or the household's name, language or country. The category names still say something about a household's diet.
- **What was sent and answered is not logged,** and only what the person saves is stored.
- **An answer that isn't as asked is not used at all.** That, text with no recipe in it, and a provider that is unreachable, busy or declines, each say what happened.
- **An organiser turns AI on in Settings,** which names the provider and model, and says what is sent and how long the provider keeps it. With AI off, or no provider set up, "Import with AI" isn't shown.

([decision](../../decisions/product.md#2026-12-30-ai-imports-and-converts-a-whole-recipe), [decision](../../decisions/product.md#2026-12-30-the-ai-provider-opens-a-recipes-link-not-the-host))

## Open questions
1. **Should unknown barcodes be kept for 30 days too (K5)?** Scanning one isn't an error, and `stock_unknown_scan` may be emptied after an hour (D16), yet one scanned often and never added is a clear sign of a missing product.
2. **What may a hosted AI provider see (K5)?** K7 lists what it sends; K5 is undecided. Errors name foods and what was done with them, and with a hosted provider they would leave the household's server.

[organiser]: ../../personas/generic/organiser.md
[member]: ../../personas/generic/member.md
[nutrition tracker]: ../../personas/generic/nutrition-tracker.md
[host]: ../../personas/generic/host.md
