# B. The food list: products and categories

Part of the [Gramstock product requirements](../../prd.md). Priority: **M** = must have at launch, **L** = later, and [re-checked before building](../../contributing/docs.md#requirements). **For** names the [personas](../../personas/README.md) a requirement serves.

## Who it's for
Mostly the [organiser], who builds and maintains the food list. Nutrition data, ranges, densities and portions matter most to [nutrition trackers][nutrition tracker], whose totals rest on them. [Members][member] only meet the food list when they scan something it doesn't know yet.

## Requirements

### B1. Products and categories
**M** · For: [Organiser]

The food list holds two kinds of **food**: **products**, the specific things you buy (a brand and size, usually with barcodes; or a loose product like "bananas"), and **categories**, collections the household names ("Milk chocolate", "Chocolate", "Pasta"). A category collects products, other categories, or both. Every food is measured in **grams or millilitres**. **Products have exact nutrition; categories have nutrition ranges** (B5), and can have default values for the products inside (B5b).

### B2. Flexible membership
**M** · For: [Organiser]

A category can contain products and other categories, **to any depth**, and any food can belong to **several** categories or to none ([decision](../../decisions/foods.md#2026-12-28-categories-are-optional)). The app prevents loops (a category can't end up inside itself).

### B3. What a product carries
**M** · For: [Organiser], [Nutrition tracker]

Products carry nutrition per 100 g / 100 ml (kcal, protein, carbs, fat, fibre, sugars, saturated fat, salt), a **package size**, and barcodes. **A product has one package size,** what one full package holds in g or ml, required unless the product is loose (B4); **another size is another product** ([decision](../../decisions/foods.md#2026-12-27-a-product-has-one-package-size-and-its-barcodes-have-no-amount)). **A barcode is 8 to 14 digits and has no amount:** a scan adds one package of the product's size, so a multipack's barcode belongs to a product whose size is the whole pack. **The food form has one barcode box,** which says what a scan of it does ("Scanning it adds 100 g to stock") or which product already has the barcode. The food list itself can hold several barcodes for a product: each one scans, and the form shows the one added first and changes only that one. Products are pre-filled from **Open Food Facts** after confirming; values it worked out from the ingredient list aren't used ([decision](../../decisions/foods.md#2026-12-26-which-open-food-facts-nutrition-values-are-suggested)). **A label's values can be per 100 of the other unit** than the product's, as when a mayonnaise bought by the millilitre is labelled per 100 g. They are kept as the label has them, with that unit, and converted through the density each time they are shown (B8, B8a): a range while the density is assumed, exact once one is set, with nothing to type again. The form shows them converted to the product's unit and says so; a value typed over one is per 100 of the product's unit ([decision](../../decisions/foods.md#2026-12-29-a-looked-up-value-is-kept-as-its-label-has-it-and-converted-when-shown)). A nutrient left empty is unknown (E6). The food form shows nutrition only to people who have it on (A4).

### B4. Loose products
**M** · For: [Organiser], [Nutrition tracker]

**Loose products** with no brand (bananas, chicken breast from the butcher, rice from a bulk bin) are products too; they **may have barcodes**, since a shop can label loose goods. A loose product has no brand or package size, so scanning its barcode asks how much (D1). They have one exact set of nutrients like any product; search Open Food Facts and **USDA FoodData Central** by name and use a result for nutrition, after confirming.

### B5. A category's nutrition is a range
**M** · For: [Nutrition tracker]

**A category's nutrition is a range from what the household has in stock.** For each nutrient (kcal, protein, carbs, fat, and the others in B3) the category shows the **minimum to maximum** per 100 g across the products inside it, at any depth, that are **in stock** (packages not "probably empty", D10). Each nutrient's range is worked out on its own, so the lowest kcal and the highest protein can come from different products. *Example:* with a milk, a 70% dark and a 85% dark bar in stock, "Chocolate (3 in stock): 510–600 kcal, 5–12 g protein, 30–50 g fat per 100 g". The products behind the range are listed. See B5a for what happens when nothing is in stock.

### B5a. Fallbacks when stock gives no range
**M** · For: [Nutrition tracker]

**Fallbacks when the stock can't give a range:** exactly one product in stock gives a single value, still marked as coming from a category. Nothing in stock: the range covers **every product in the category** in the food list, labelled "none in stock: range across all known chocolate". No product inside with a value for a nutrient: the category's own default (B5b), otherwise a data gap (B11).

### B5b. Default nutrition on a category
**M** · For: [Organiser], [Nutrition tracker]

**A category can have default nutrition values,** typed or picked from USDA (B4), that **the products inside it use for every nutrient they have no value for**. Brussels sprouts sold in four packages are four products with one set of values, typed once. A product's own value always wins, so a value can be typed over on any of them ([decision](../../decisions/foods.md#2026-12-30-a-category-can-have-default-nutrition-for-the-products-inside)).

- **Which category's:** for each nutrient, the nearest category that has it (B6). A category's empty boxes are filled the same way from the categories above it.
- **Categories that disagree:** when two at the same distance have different values for a nutrient, the food gets **no default at all**, and the form names them. Until values are typed on it, they are unknown.
- **Only defaults flow down, never a category's range** (B5), so a category's figures can't feed back into themselves. The range counts each product with its own values and the defaults it uses.
- **Only between foods with the same measure:** defaults per 100 ml aren't used by a product in g, and the form says so.

The food form shows the defaults in grey in the empty boxes, and says which category they come from. They aren't copied to the product, so changing them on the category changes every product that uses them. A product whose values are all covered isn't a data gap (B11). A category's form says how many of the products behind its range are on default values.

### B6. Settings flow down the tree
**M** · For: [Organiser]

**Average unit weight, density and default nutrition (B5b)** set on a category apply to everything inside it, unless set closer to the food. The food's own value wins first, then the nearest category; when two categories at the same distance disagree, the household picks which one wins for that food. **Density is the exception:** categories that disagree give the food neither value, so the assumed density applies (B8a); the form names them and their values, and the household can type the right one on the food itself (B8). Default nutrition does the same (B5b).

**Dates and shelf life don't flow down:** a product picks its shelf life itself (C2). A minimum in stock doesn't either (B9).

### B7. Average unit weight
**M** · For: [Organiser], [Nutrition tracker]

A food that comes in natural units of varying size (eggs, bananas, onions) can be marked as a **unit item**, with the weight of an average unit (1 egg = 50 g). One weight per food; set on a category, it applies to everything inside (B6). **Amounts are still typed and stored in g or ml.** The weight only lets a recipe say about how many that is, as a comment beside the amount ("150 g, about 3"), and suggests the weight when a pasted recipe counts in pieces (E9b). Pre-filled from USDA FoodData Central where it has one, shown with its source and editable ([decision](../../decisions/foods.md#2026-12-24-a-food-has-one-average-unit-weight-and-nothing-is-typed-in-pieces)).

### B7a. Spoon measures for every food
**M** · For: [Organiser]

Teaspoon = 5 ml and tablespoon = 15 ml are built in, so no food needs its own spoon portions. For a food measured in grams they convert through its density (B8); with none set, through the assumed density (B8a). Cups, ounces, pieces and pinches are not measures (metric only, J5): a recipe asks for grams, millilitres or spoons. A pasted recipe may hold them until it is converted (E9a).

### B8. Density
**M** · For: [Organiser], [Nutrition tracker]

**Density** (g per ml), so a recipe can use ml of something measured in g, or the reverse. **Pre-filled automatically** from food databases (USDA FoodData Central portion weights, and the FAO/INFOODS density table if its licence allows), always tried first, and shown with its source and editable. **For a food no database recognises,** the household can type a density, or weigh the food while converting a pasted recipe (E9b), which fills it in. Until it has one, the food is listed as a data gap (B11) and uses the assumed density (B8a). So does a food whose categories disagree (B6).

### B8a. Assumed density where none is set
**M** · For: [Organiser], [Nutrition tracker]

A food nothing gives a density is assumed to be **1 g/ml ± a margin**: **15 % by default** (0.85–1.15 g/ml), which the household can change in its settings, from 0 % to 90 %. The setting says what it does and shows the range it gives. It applies wherever an amount has to cross between g and ml. Its nutrition is **never left out** for lack of a density: a category's range and a recipe line get a **min–max range** across those densities, and say which foods were assumed, "assumed density" (F11). Where one number is needed (stock totals, what cooking takes, automatic portions F3, cookable now E8, shopping G2, a box of the food form B3), the middle, 1 g/ml, is used. **Nothing is stored on the food:** the density box is empty, shows 1 as a placeholder (or the value its categories give, B6) and says it is a guess; a value can be typed at any time. For something bought as a concentrate and measured by what it makes, such as 80 g of bouillon for 8 litres, the density is the weight behind 1 ml of what is measured: 0.01. The food stays a data gap (B11) until it has one, so it can be chased down ([decision](../../decisions/foods.md#2026-12-29-a-food-with-no-density-counts-as-1-gml-give-or-take-15)).

### B9. Keep stocked
**M** · For: [Organiser]

"Keep stocked" on a category, not on a product, with a minimum amount in g or ml (at least 1000 ml of milk). Any product inside it, at any depth, counts ("always have some dark chocolate"). A minimum is a category's own: it isn't passed down (B6).

### B9a. Not stocked
**M** · For: [Organiser]

A food can be marked as never kept in stock (tap water, ice, boiling water). It's always available for cooking and cookable now (E8), is never deducted, never goes on the shopping list, and can't be scanned in or kept stocked (the app refuses and says why). It still counts in recipes' weight and nutrition like any food.

### B10. Browse the food list
**M** · For: [Organiser]

Browse the food list as a tree from any category, and see every category a food belongs to.

### B11. Data gaps
**M** · For: [Organiser], [Nutrition tracker]

Show data gaps: foods missing nutrition, package sizes or density, and the recipes affected. Nutrition gaps are built first, the rest later ([decision](../../decisions/foods.md#2026-12-26-data-gaps-start-with-what-nutrition-needs)).

### B14. Changing a food's measure
**M** · For: [Organiser]

**Changing a food's measure** (g ↔ ml) is allowed only while nothing refers to it: no packages, recipe lines, plan entries, keep-stocked rule or shopping entries. Its nutrient values are converted with the density that applies (B8, B8a) at the same time. Otherwise the app refuses and lists what refers to the food; the way out is a new food.

### B15. Duplicates
**M** · For: [Organiser]

**Two products can't share a name, brand, package size and measure,** ignoring case and extra spaces ([decision](../../decisions/foods.md#2026-12-27-two-products-cant-share-a-name-brand-and-package-size)). Among loose products the name alone decides. Deleted products and recipes' dishes don't count. Creating or changing a product into one you already have is refused, wherever it is done, and the food form says so while it is typed ("You already have this product"), with a link to open that one.

Short of that, creating a food whose name matches an existing one after ignoring case, accents and word order, is a near-miss of it ("Cumin" / "Cumin ground", "Butter, unsalted" / "Unsalted butter"), or comes from the same Open Food Facts or USDA entry, shows those foods first, to use one or to confirm the new food is different. Packaged products whose brand or package size differ aren't warned about, as that is normal (B3).

A **category** that matches a new **product's** name isn't a duplicate of it. The app says the category exists and asks whether to put the product in it; saving waits for a yes or a no.

### B16. Categories are quick to make
**M** · For: [Organiser]

A category is created **in place**, by typing its name wherever a food is chosen (scanning in, a recipe ingredient, keep-stocked, the shopping list), with no separate setup screen; its measure is taken from the food it's created for, or from the g/ml amount typed. A suggested category (D3) is created with one tap. Wherever a category is created or offered, one line says what it does: recipes, keep-stocked and shopping can ask for "any of these", and unit weight and density apply to everything inside (B6).

### B17. One screen creates a food
**M** · For: [Organiser]

**One screen creates a food with everything it needs:** measure, package size, barcode, categories, nutrition, average unit weight, density, shelf life and "not stocked", with the pre-filled values shown there to confirm. **Shelf life is on a product's form only** (C2), where values of its own can also be saved as one for others; **keep-stocked is on a category's only.** **No setting is reachable only after the food is saved**; the same screen edits it later. Rarely needed fields are tucked away, not moved to another step. While the food can't be saved, a line under Save says what is missing.

### B18. Delete a food
**M** · For: [Organiser]

A food can be **deleted** from its own screen, after one confirmation that says what stays and what goes. **A deleted category's settings go with it** (minimum stock, density, average unit weight and default nutrition): they stop applying to the foods that were in it. Products keep their shelf life. A deleted food leaves the food list, the pickers and the scan screen's choices, and can't be edited or given packages. **Nothing that points at it breaks:** packages still on the shelf stay there and can be scanned out, and past days and cooks keep showing its name. Its barcodes stay taken, so scanning one says the product was deleted. The food is archived, not erased (ERD rule 6.3, [decision](../../decisions/foods.md#2026-12-22-deleting-a-food-archives-it-from-the-foods-own-screen-what-a-deleted-category-set-now-stops-applying)). A recipe's dish is the exception: it is renamed and deleted only from its recipe ([decision](../../decisions/recipes.md#2026-12-24-a-dish-is-renamed-and-deleted-only-from-its-recipe)).

### B19. How products are shown
**M** · For: [Organiser], [Member]

A product's name says what it is, without its brand or amount ("Dark chocolate 70%"); the brand and package size are its own fields (B3). **Each person chooses how products are shown to them**, everywhere in the app, as a pattern: `{name}`, `{amount}` (the package size) and `{brand}` are filled in for each product, and anything else shows as typed. The default is `{name} - {amount} - ({brand})`, shown as "Dark chocolate 70% - 100 g - (Cacao Lane)". A pattern without `{name}` is refused, so that products can be told apart. **What a product lacks is left out** with the brackets around it and the dash or other text before it (after it, when it would have come first), so a loose product with no brand or package size shows as "Bananas" ([decision](../../decisions/foods.md#2026-12-24-a-product-name-pattern-leaves-out-what-a-product-lacks)). `{amount}` is always the product's package size. Where a screen shows size and brand in places of their own (the stock view's row per product, D13), the name stands alone there. Categories are always shown by their name.

### B20. Special categories
**M** · For: [Organiser], [Nutrition tracker]

**Every household has two special categories, Fruit and Vegetable,** made for it, named in its language, whether or not anyone has nutrition on. A category it already has with one of those names becomes the special one, with what is in it. **They can be renamed but not deleted,** and the form says so: being inside one, at any depth (B2), is what makes a food count as fruit or a vegetable (I3). There is no fruit or vegetable setting on a food itself. In every other way they are ordinary categories ([decision](../../decisions/foods.md#2026-12-29-fruit-and-vegetable-are-categories-every-household-has)).

### B12. Merge foods
**L** (re-check before building) · For: [Organiser]

Merge two foods that turn out to be the same.

### B13. Contribute to Open Food Facts
**L** (re-check before building) · For: [Organiser]

Contribute a missing product back to Open Food Facts.

## Open questions
- **Why must a barcode be 8 to 14 digits (B3)?** The limit is built, and no reason for it is recorded.

[organiser]: ../../personas/generic/organiser.md
[member]: ../../personas/generic/member.md
[nutrition tracker]: ../../personas/generic/nutrition-tracker.md
[host]: ../../personas/generic/host.md
