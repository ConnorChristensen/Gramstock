# Decisions: Foods

The food list: products and categories, barcodes, measures, densities, portions and nutrient values ([B](../features/b-foods/prd.md), [L](../features/l-languages-and-regions/prd.md)). Part of the [decisions log](README.md). Newest first.

---

## 2026-12-30: A category can have default nutrition for the products inside
- **Decision:** nutrition values can be set on a category, and a product inside uses them for each nutrient it has no value for. They follow the rule for inherited settings (nearest category first); categories that disagree on any nutrient give none. A category's range is still worked out from its products and never flows down.
- **Alternatives:** (1) Several sizes and barcodes in one product. (2) One kind of product for processed food and another for commodities. (3) Copying values from one product to the next. (4) A product using either only its own values or only the category's.
- **Why:** shops sell the same food, such as Brussels sprouts, under several brands and sizes. A barcode stands for one brand and size, so each is a product, and several in one product feels like products inside a product. What they share is what the food is, which their category already says, and density already flows down this way, so there is no new idea to learn. Whether brand matters differs per food and household (olive oil, eggs), so no fixed kind of product would fit. Copied values have to be corrected one by one. Filling each empty box lets a label that leaves out fibre still use the category's.
- **Given up:** a product can mix its label's values with the category's, and the two may not add up. A nutrient can't be marked unknown on a product while its category has a default. Values on a broad category reach everything inside it that has none. Defaults don't cross between g and ml, though a density could convert them.
- **Affects:** B5a, B5b, B6, B11, B18, `nutrition_food_value`. Extends [one package size per product](#2026-12-27-a-product-has-one-package-size-and-its-barcodes-have-no-amount), which had the same food in two sizes entered twice with its nutrition.

## 2026-12-29: Fruit and Vegetable are categories every household has
- **Decision:** the catalog makes a Fruit and a Vegetable category for each household, marks them as special, and refuses to delete them (B20). Membership of one says a food is fruit or a vegetable ([I3](nutrition-and-planning.md#2026-12-29-fruit-and-vegetables-are-what-is-in-their-two-categories)). An existing category with the same name is taken for it.
- **Alternatives:** a yes or no on every food; a tag kept by nutrition that looks like a category; making them only when someone turns nutrition on; a second category beside one the household already has.
- **Why:** a category is something the household already fills, browses and renames, and one "Apples" category inside Fruit answers for every apple. A yes or no on each product is one more thing to fill in, and a second way of grouping foods to learn. The mark, not the name, carries the meaning, so renaming is safe and only deletion has to be refused.
- **Given up:** the catalog knows two words from nutrition, so a catalog without nutrition has these categories too. A household that doesn't want them can't remove them. A category taken for its name may hold something that isn't fruit, such as juice, which then counts until it is moved out.
- **Affects:** B20, I3, `catalog_food.special`.

## 2026-12-29: A looked-up value is kept as its label has it, and converted when shown
- **Decision:** each of a food's nutrient values records what it is per 100 of when that isn't the food's measure (`per_measure`), and is converted through the density on each read: a range while the density is assumed (B8a). A typed value is per 100 of the food's measure.
- **Alternatives:** (1) Convert once when saving. (2) Leave the box empty for the household to type. (3) Change the product's measure to the label's.
- **Why:** the unit a label uses is not the household's choice: a mayonnaise bought in ml can be labelled per 100 g, and they shouldn't have to do sums or go without for it. Converting once would save a guess as if it were fact, and setting the density later would correct nothing. A measure can't change once a food is in use (B14), and it follows how the package is sold, not how it is labelled.
- **Given up:** every read of such a value needs the food's density, and the value a form shows isn't the one stored. A concentrate measured by what it makes, such as 80 g of bouillon for 8 litres, comes out far too high at 1 g/ml until its density is typed (0.01), and nothing detects that.
- **Affects:** B3, B8a, `nutrition_food_value`.

---

## 2026-12-29: A food with no density counts as 1 g/ml, give or take 15 %
- **Decision:** a food nothing gives a density is assumed to be 1 g/ml everywhere g and ml cross, category ranges and stock totals included. Where nutrition is shown as a range, it spans ±15 % and names the foods assumed; where one number is needed, 1 is used. The density box shows 1 as a placeholder, says it is a guess, and nothing is stored.
- **Alternatives:** exactly 1 g/ml with no range; leave such a food out of category ranges and stock totals.
- **Why:** 1:1 is accurate enough for most people and foods, so nothing has to be looked up first. The range makes it plain that the figure rests on a guess, and gives anyone who wants better numbers something to chase down. Leaving foods out understated what is at home.
- **Given up:** foods far from water fall outside the range (honey and syrups, about 1.4 g/ml). Stock totals and the food form's boxes are single numbers that don't show the guess.
- **Affects:** B3, B6, B7a, B8, B8a, B11, B14, D4, D7. Extends "A recipe line with no density assumes 1 g/ml ± 15 %" from recipe lines to category ranges and stock totals.

---

## 2026-12-28: Categories are optional
- **Decision:** a product can be in any number of categories, or none.
- **Alternatives:** at least one category for every product.
- **Why:** a category was required so that every product had somewhere to take its dates from. [A product now picks its shelf life itself](stock.md#2026-12-28-a-product-picks-one-named-shelf-life), so a missing category no longer leaves it incomplete, and one thing less stands between a new package and the shelf.
- **Given up:** a product in no category isn't found by a recipe or keep-stocked minimum that asks for a category, and is a row of its own in the stock view, until someone puts it in one.
- **Affects:** B2, B2a (dropped), B17, B18, D3, `modules/catalog`. Supersedes "Every product is in at least one category", so "A food is set up on one screen; categories are optional and made in place" stands.

## 2026-12-28: Every product is in at least one category (superseded by [categories are optional](#2026-12-28-categories-are-optional))
- **Decision:** every product is in one or more categories of the household's choosing. None has to share its name, and the app makes none by itself.
- **Alternatives:** a category with each product's name, made by the app; categories optional.
- **Why:** where a product's categories disagree, [rules settle it](stock.md#2026-12-27-where-categories-disagree-the-strictest-wins-superseded-by-one-named-shelf-life-per-product), so the household can arrange them however it likes. At least one means a product always has somewhere to take its dates and shelf life from, so it can be complete.
- **Given up:** a value for one product alone needs a category made for it, and every new product has to be put somewhere before it saves.
- **Affects:** B2a, B15, B17, B18, `modules/catalog`. Supersedes "Every product is in a category with its name", so "A category with a new product's name is offered as its category" stands. Changes "A food is set up on one screen", where categories are optional.

## 2026-12-27: Every product is in a category with its name (superseded by [every product is in at least one category](#2026-12-28-every-product-is-in-at-least-one-category-superseded-by-categories-are-optional))
- **Status:** dishes being left out, and what renaming and deleting do, are proposed, not yet confirmed.
- **Decision:** every product but a dish is directly in a category that has its name, made by the app if there is none, and can be in any number of others. The shelf-life table will fill that category.
- **Alternatives:** categories optional; at least one category of the household's choosing; exactly one direct category.
- **Why:** every product then has a place for its dates and shelf life, so it can be complete, and the values of one kind of food never land on a broad category such as "Protein". The brands and sizes of one thing share it.
- **Given up:** many categories hold a single product, and a name appears twice in the pickers, as a product and as a category.
- **Affects:** B2a, B15, B16, B17, B18, C3, C7. Supersedes "A category with a new product's name is offered as its category"; changes "A food is set up on one screen", where categories are optional.

## 2026-12-27: A deleted category's settings go with it
- **Status:** that settings from higher up still reach through a deleted category is proposed, not yet confirmed.
- **Decision:** once a category is deleted, nothing it set applies to the foods that were in it. Packages keep their dates.
- **Alternatives:** its settings keep flowing down, since the household deleted the category and not what it said about its foods.
- **Why:** deleted means gone. Nobody can see or edit a deleted category, and a product's form has to be able to name where each value comes from and link to it, so nothing should come from a place that can't be reached.
- **Given up:** deleting a category can change what a later scan or opening dates a package, and there is no way to bring the category back yet.
- **Affects:** B6, B18, C1, C2; [B's ERD](../features/b-foods/erd.md). Changes "Deleting a food archives it, from the food's own screen".

## 2026-12-27: Two products can't share a name, brand and package size
- **Decision:** a product with the same name, brand, package size and measure as one in the food list is refused, with a link to that one. Loose products are told apart by name alone. Similar names still only warn.
- **Alternatives:** warn, as for similar names.
- **Why:** making the exact same product twice only leads to confusion. The two would look the same in every list and picker, and a warning can be clicked past, leaving its stock split between them. Where the things really differ, the name, brand or size can say so.
- **Given up:** two things that do differ but share all three need a longer name.
- **Affects:** B15, `modules/catalog`. Changes "Warn about likely duplicate foods when one is created".

## 2026-12-27: A product has one package size, and its barcodes have no amount
- **Decision:** a packaged product has one package size, and a scan of its barcode adds one package of it. Another size is another product. The food form and the unknown-barcode panel hold a product to one barcode of 8 to 14 digits; the catalog keeps any number.
- **Alternatives:** an amount on every barcode, so that one product covers the sizes different shops sell; a form that lists every barcode.
- **Why:** the size a product shows is then always the size of its packages on the shelf, so its name and stock can be trusted. And **product and category stay clearly apart:** with several sizes and barcodes in one product, it was harder to see what belongs in a product and what in a category, which makes the app less intuitive. Sizes that belong together go in a category. The catalog still takes several barcodes, so products that have two keep both, and both scan.
- **Given up:** the same food in two sizes is entered twice, with its nutrition. A barcode the form doesn't show can't be seen or removed on screen. Shops' own codes that aren't 8 to 14 digits are refused.
- **Affects:** B3, B4, B17, B19, D1, D3, `catalog_barcode`, the stock module's `scanIn`. Supersedes "Every barcode of a packaged product has an amount and adds one package".

## 2026-12-27: Every barcode of a packaged product has an amount and adds one package (superseded by [one package size per product](#2026-12-27-a-product-has-one-package-size-and-its-barcodes-have-no-amount))
- **Decision:** a packaged product's barcode has a required amount in g or ml, and a scan adds one package of it. There is no count of packages per scan, so a multipack's barcode takes the amount of the whole pack. A product with barcodes is not asked for a package size, which is taken from them. A loose product's barcode has no amount, and its scan asks (B4).
- **Alternatives:** an optional amount that falls back to the package size; a count of packages per scan beside the amount.
- **Why:** one rule to read on the form: what is beside a barcode is what scanning it adds. A second box for a count is one more thing to set on every barcode for the few that are multipacks, and the amount already says how much comes in.
- **Given up:** a multipack is one package in stock, so scanning one item of it out removes all of it, and it counts as one towards a minimum number of sealed packages (B9). The author's Grocy data has a count of 12 on three barcodes.
- **Affects:** B3, B17, D1, D3, `catalog_barcode`, the stock module's `scanIn`.

## 2026-12-27: A barcode can carry its own amount (superseded by the entry on every barcode having one)
- **Decision:** a barcode may have an amount in g or ml. A scan adds that amount per package; with none it adds the product's package size, or asks for the amount of a loose product (B3, D1). The product keeps one package size.
- **Alternatives:** one product per size, gathered in a category; asking for the amount at every scan.
- **Why:** shops sell the same commodity, such as Brussels sprouts, in different sizes under their own barcodes. To the household it is one food with one set of nutrients, so separate products would mean entering it again for each size, and asking at every scan means typing what the barcode already says.
- **Given up:** a product's name and stock row show the product's own package size, which may not be that of the packages on the shelf, and the sizes under one product share its brand and nutrition.
- **Affects:** B3, B4, D1, D3, `catalog_barcode`.

## 2026-12-27: A category with a new product's name is offered as its category
- **Decision:** when a new product's name matches a category (B15), the form says the category exists and asks whether to put the product in it, instead of warning that the food already exists. Saving waits for a yes or a no.
- **Alternatives:** the duplicate warning for categories too; adding the product to the category without asking; an offer that can be ignored.
- **Why:** a package of Brussels sprouts beside a "Brussels sprouts" category is expected, not a mistake, and the category is most likely where it belongs, so recipes and keep-stocked that ask for the category then count it. Asking leaves the choice with the household, since a shared name doesn't prove membership.
- **Given up:** one more tap when the product doesn't belong there, and a form that won't save until the question is answered.
- **Affects:** B15, B16.

## 2026-12-26: Data gaps start with what nutrition needs
- **Decision:** the data gaps (B11) list foods missing nutrition, and foods whose food group is unconfirmed once food groups exist (I3). Gaps in density, package size and shelf life, and the recipes affected, come later.
- **Alternatives:** all of B11 at once.
- **Why:** the nutrition build needs only its own gaps: they are what turns a total into "at least". The others serve stock and expiry, which work without the list.
- **Given up:** until then, nothing lists the foods missing a density, a package size or a shelf life, or the recipes a gap affects.
- **Affects:** B11.

## 2026-12-26: Densities are typed first, looked up later
- **Status:** the upper limit is proposed, not yet confirmed.
- **Decision:** the first version of density (B8) has no lookup: a household types it on a food or a category, and it is marked `manual`. A typed density is above 0 and at most 100 g/ml.
- **Alternatives:** wait for the USDA lookup.
- **Why:** a category holding foods in g and in ml can't count its stock without a density, and USDA search is put off. The limit is far above any food and only catches a number typed in the wrong box.
- **Given up:** B8's pre-filled values, until the lookup exists.
- **Affects:** B6, B8, `catalog_food`.

## 2026-12-26: Which Open Food Facts nutrition values are suggested
- **Decision:** only values that come from a label or another named source, never those Open Food Facts estimated from the ingredient list. One set of values is used, not a mix of several: the first, by the source's own order, that holds one of the eight nutrients, is for the product as sold and is in the food's measure (per 100 g or a serving in g for a food in g, ml for one in ml). Values per serving are converted to 100. Carbohydrate is suggested only when it is known whether fibre is in it: every country the product is sold in labels it the same way, or its fibre is 0. The countries known to leave fibre out are those of the EU, the United Kingdom, Australia and New Zealand, and the United States is known to count it in ([sources](../../sources/open-food-facts/src/nutrition.ts)); any other is unclear. Otherwise the box stays empty and the form shows the number found, to be checked against the package.
- **Alternatives:** (1) Open Food Facts' own combined set, which fills gaps with estimates and mixes labels. (2) Decide the carbohydrate basis from the household's country.
- **Why:** a guessed value would look like a label's (the PRD: never make up nutrient values). The record lists where a product is sold, not whose label was typed in, so the household's country doesn't settle it either. Read from three products on 2026-12-26 (API v3.6). Leaving out sets in the other measure loses little: of 75 drinks measured in ml in a sample of 100 from the staging server (2026-12-26), 69 had a set per ml with values, 2 only per g and 4 no label values.
- **Given up:** products sold in both the US and Europe, often the best-known ones, need the carbohydrate typed.
- **Affects:** B3, L11; `sources/open-food-facts`.

## 2026-12-24: A food has one average unit weight, and nothing is typed in pieces
- **Decision:** a food that comes in natural units (eggs, bananas) can have the weight of an average unit. Amounts are typed and stored in g or ml everywhere; the weight only shows about how many units that is, as a comment, and suggests weights for pasted recipes. It replaces named portions.
- **Alternatives:** named portions, several per food ("1 large egg", "1 medium egg"), usable as an amount in recipes and the plan; pieces in the plan only.
- **Why:** units vary in size, so a count is an estimate and the weight is the fact. One number per food is less to set up and explain.
- **Given up:** "2 eggs" can't be typed: the person works out or weighs the grams. Sizes of one food can't be told apart, except as foods of their own.
- **Affects:** B6, B7, B7a, B17, E1, E9a, F1, L6, `catalog_food.unit_weight`; supersedes the piece weights in "Piece weights pre-filled" below.

## 2026-12-24: Categories that disagree on density give none; the household types it on the food
- **Decision:** when two categories at the same distance have different densities, the food has none until one is typed on it, and the form names both values. Until then the assumed density applies (B8a). A density always comes from a food database where one matches; typing or weighing is for foods none recognises. This follows the design.
- **Alternatives:** pick the category that wins, as for every other inherited setting (B6).
- **Why:** density is a fact about the food, so its own value is a better answer than choosing between two others.
- **Given up:** one setting behaves differently from the rest, and the food no longer follows either category.
- **Affects:** B6, B8, B8a, [ERD](../erd.md) section 7.


## 2026-12-24: A product name pattern leaves out what a product lacks
- **Decision:** in a name pattern (B19), a placeholder the product has no value for disappears with the brackets or quotes around it and the text that separates it from the part before (after, when it would have come first). Text at the very start and end of the pattern stays. With the default pattern a loose product shows as its name alone.
- **Alternatives:** empty the value only and keep everything typed; a syntax for marking optional parts, such as square brackets.
- **Why:** loose products have no brand or size, and "Bananas -  - ()" reads as a fault. The default pattern works without the person writing anything about missing parts.
- **Given up:** a word typed between two parts ("{amount} of {name}") counts as a separator, so it goes with the missing part.
- **Affects:** B19, `shared/src/product-name.ts`.

---

## 2026-12-23: A saved change to a food is confirmed in the Save button
- **Decision:** saving a change to a food keeps its form open, and the Save button shows a tick and "Saved", animated in, for two seconds (no animation where the device asks for reduced motion). Screen readers hear which food was saved. A new food still leads to a confirmation that offers to add another.
- **Alternatives:** a confirmation page that offers to keep editing.
- **Why:** confirming a change needs no page of its own; the person stays where they were.
- **Affects:** B17, `modules/catalog/ui`.

---

## 2026-12-22: Deleting a food archives it, from the food's own screen (what a deleted category set [now stops applying](#2026-12-27-a-deleted-categorys-settings-go-with-it))
- **Decision:** the food form (B17) of an existing food has a "Delete food" button that asks once and then calls the catalog's `archiveFood`. The word the person sees is "delete"; the food is archived (ERD rule 6.3), so packages, past days and cooks that refer to it keep working. The button is absent on a new food and on one already deleted, which opens with a notice instead of a form that would be refused. A deleted category's members move to the top level of the food list. The wording of this decision is not yet confirmed.
- **Alternatives:** erase the row (breaks stock's packages, saved days and recipes, and the architecture decision of 2026-12-19 forbids it); a trash view with restore; a delete button in the browse list.
- **Why:** people think "delete"; the data rule is "archive". Saying delete and archiving keeps the screen simple and the history whole. One confirmation is enough because nothing is lost.
- **Given up:** a deleted food's name and barcodes stay taken, and there is no way to bring one back yet.
- **Affects:** B17, B18, `modules/catalog/ui`.

---

## 2026-12-22: Browsing the food list is a lazy tree; the shell's navigation reuses screen titles
- **Decision:** `/foods` shows the top level (foods in no category) and opens a category to its members only when asked, one `browse` call per opened category. A food in several categories appears under each, and every food names the categories it is directly in (`parents`). Choosing a food opens its form. The shell's navigation bar ([its destinations](../../web/docs/navigation.md)) takes its labels from the screens' own messages, so it has none of its own.
- **Alternatives:** load every food and build the tree in the browser (`listFoods` plus memberships); a tree inside the food form only.
- **Why:** hundreds of foods and deep categories stay quick on a phone, and the API already answers one level at a time. Labels from the screens keep each language's wording in one place.
- **Given up:** a category's members load one level at a time, and a food's categories cost one small call per food shown.
- **Affects:** B2, B10, J2, L1; `modules/catalog/ui`, `web`.

## 2026-12-22: Shelf lives can be typed in months or years, and are saved as days (its unit is now [saved too](stock.md#2026-12-28-a-shelf-lifes-lengths-keep-the-unit-they-were-typed-in))
- **Decision:** each shelf-life box on the food form has an inline days / months / years toggle. The form turns what is typed into whole days (a month is 30 days, a year 365) and shows the result ("= 180 days") before saving; only days are ever sent. An edit always opens in days. Proposed by the agent, not yet confirmed by the user.
- **Alternatives:** store the unit the person chose; calendar-exact months and years; opening an edit in the largest exact unit.
- **Why:** "6 months" is how a package says it, but stock and its contract count whole days, and a stored unit would make every date calculation depend on a calendar. A fixed conversion shown on screen is strict and loud, and nothing is guessed.
- **Given up:** a month or year typed here is not calendar-exact (12 months is 360 days, not 365), and the box does not remember the unit after saving.
- **Affects:** C2, C5, B17, `modules/catalog/ui`.

---

## 2026-12-22: Categories are shown as cards in a family tree on the food form
- **Decision:** on the food form (B17) the food is a card with a plus on top that adds a category card above it, joined by a line, and a plus underneath that adds a food inside it, greyed out for a product with a hover note that a product can't contain other foods. A category card above is picked from the existing ones or named new, is fully editable there (renamed, given categories of its own, any depth), and a card inside is an existing food or a new category or product with a name (and a product's measure and size). One floating Save button saves everything on the screen.
- **Alternatives:** a list of category chips with a picker (the earlier form); pickers only, with no editing of a category from a food's form; the whole food form nested inside every new card.
- **Why:** the parent-child relationship is the core of the food list (B1, B2, B6) and is easier to understand drawn than listed. Allowing several parents and any depth matches what the catalog stores.
- **Given up:** a wide layout (horizontal scrolling on a phone when cards sit side by side). A food made in a card has only its name (and a product's size and measure) until it is opened. The tree shows a category's direct members but not other members of the categories above.
- **Affects:** B2, B10, B16, B17, `modules/catalog/ui`.

---

## 2026-12-24: A card on the food form can be changed to another food
- **Decision:** a card's food can be reassigned on the food form, for example to put an "Oregano" category between a product and "Condiments & Spices". How it works is not yet confirmed: a "Change" button on each card opens the same picker as an empty card, and the line moves to the food chosen.
- **Alternatives:** × then + (loses the categories just added above the card, and doesn't look like a way to reassign); a picker in the name box (renaming and reassigning would share one box); an "insert between" button on the lines (only covers inserting).
- **Why:** the name box renames a food everywhere, so reassigning needs its own control.
- **Given up:** one more button on every card.
- **Affects:** B2, B16, B17, `modules/catalog/ui`.

## 2026-12-21: The food form lives in the catalog's UI package, and a packaged product needs a size
- **Decision:** the food form (B17) is the screen of `modules/catalog/ui`, not of stock's. It reads and writes stock's shelf life and "not stocked" through stock's contract, and leaves them out when stock isn't installed. The form creates the food's ID and sends one repeat-safe write per module in order; on a failure it stays open and saving again resends everything. It asks for a package size for every non-loose product. Proposed by the agent, not yet confirmed by the user.
- **Alternatives:** put the form in stock's UI, which already holds a catalog client for its product picker; a server-side workflow that writes all modules at once; letting a product be saved with no size.
- **Why:** the food list is the catalog's, and ERD section 10 gives each module its own screens, so a catalog-only pantry shows the form without stock. A module may use another's contract, so the form can still set what stock keeps. A workflow would need a mechanism no other screen needs when the person is there to retry (the earlier decision above). Stock refuses a package of a product with no size (`package_size_unknown`), so a product saved without one would be a dead end found later at the cupboard.
- **Given up:** the catalog's UI package depends on stock's contract. A packaged product can't be saved before its size is known, even though the catalog would allow it.
- **Affects:** B17, B15, B16, D1, `modules/catalog/ui`.

---

## 2026-12-21: A loose product can have barcodes; scanning one asks for the amount
- **Decision:** loose products (B4) may have barcodes. A scan of one asks how many g or ml to add. They still have no brand.
- **Alternatives:** no barcodes on loose products (the earlier rule); a separate "labelled loose" kind.
- **Why:** their local shop prints a barcode for every product, loose ones included, so scanning is the fastest way to find the food. The amount can't come from a package size, so the app asks.
- **Given up:** a loose product's barcode adds one package of a typed amount, so `packages_per_scan` means nothing for it, and the scan needs one more step than a packaged product.
- **Affects:** B3, B4, D1, D13, `catalog_product.loose`, `catalog_barcode`. Supersedes the "no barcode" part of "Loose foods are products, with exact nutrition" below.

## 2026-12-19: A recipe line with no density assumes 1 g/ml ± 15 % (household setting), shown as a range
- **Decision:** when a recipe line crosses g and ml and the food has no density, the density is assumed to be 1 g/ml ± a margin: 15 % by default (0.85–1.15 g/ml), changeable per household from 0 % to 90 %. The line's nutrition counts as a min–max range marked "assumed density"; the middle (1 g/ml) is used where one number is needed (portions, deductions, cookable now, shopping). The food stays a data gap. Category ranges and stock totals still leave such products out.
- **Alternatives:** the earlier rule (no density: the recipe can't be calculated, every nutrient unknown); assume exactly 1 g/ml; a fixed margin built into the code.
- **Why a setting:** a household that cooks with syrups or measures flour by volume can widen the margin to cover them; one that wants tighter numbers can narrow it. Only the ends change: the middle stays 1 g/ml, so portions, deductions and shopping don't move with it. The cap of 90 % keeps the low end above 0 g/ml.
- **Why:** from a Tandoor pain point: an ingredient with known nutrition was dropped from the dish's total only because its amount was in ml and its nutrition per 100 g. Losing a whole recipe's nutrition over one missing density is worse than a labelled range. A range, unlike a bare 1 g/ml, shows the uncertainty and is marked as assumed, so it isn't the "quietly wrong" value the earlier density decision ruled out.
- **Given up:** at the default 15 %, the range can be wrong rather than just wide for foods far from water: honey and syrups (about 1.4 g/ml) and dry goods measured by volume, such as flour (about 0.5–0.6 g/ml), sugar or oats. These depend on the density lookup (B8) finding a value, on the data-gap list, or on the household widening the margin (which widens every assumed range, not just theirs). Middle values used for deductions and shopping can be off by as much as the food's real density differs from 1 g/ml. One more setting.
- **Affects:** B7a, B8, B8a, E6, F11, `catalog_household_settings`; partly supersedes "Densities are pre-filled from databases" below (recipe lines only).

## 2026-12-19: A food is set up on one screen; categories are optional and made in place
- **Decision:** the screen that creates a food sets everything about it, across modules (B17). Categories are optional, and a new one is created by typing its name wherever a food is chosen, with a one-line note on what categories do (B16).
- **Alternatives:** Grocy's way: create the product, then add units and conversions on later screens; a separate category-management screen; requiring a category for every product.
- **Why:** Grocy pain points: units could only be added after a product existed, which wasn't clear on first use, and making a parent product took a long time with no clear sense of what it was for.
- **Given up:** a longer create screen (rare fields tucked away), and a create that writes to several modules without a workflow, relying on repeat-safe writes and the user retrying. Products without categories inherit no household settings (B6), so they rely on their own pre-filled values.
- **Affects:** B16, B17, D3.

## 2026-12-19: A food's measure changes only while nothing uses it
- **Decision:** g ↔ ml can change only while no package, recipe line, plan entry, keep-stocked rule or shopping entry refers to the food, with nutrient values converted by density. Otherwise it's refused with the list of references.
- **Alternatives:** Grocy's way: allow it with a conversion and rescale every stored amount, including history.
- **Why:** amounts in the food's measure live in five modules, including frozen history (movements, snapshots). Rescaling them all is a large cross-module rewrite where a mistake corrupts history silently. Refusing is strict and simple, and a wrong measure is usually noticed while setting a food up.
- **Given up:** fixing a wrong measure on a food already in use means creating a new food (and, until merging exists, B12, re-pointing recipes by hand).
- **Affects:** B14, ERD workflows.

## 2026-12-19: Warn about likely duplicate foods when one is created (for products with the same name, brand and size, superseded by [refusing them](#2026-12-27-two-products-cant-share-a-name-brand-and-package-size))
- **Decision:** creating a food with the same or a nearly identical name, or from the same Open Food Facts or USDA entry, shows the existing matches first. Merging foods stays later (B12).
- **Alternatives:** no check; merging at launch; refuse near-duplicates.
- **Why:** after only 45 recipes the author's Tandoor has "Butter", "Butter Salted", "unsalted butter" and "Butter Unsalted", plus "Cumin" and "Cumin ground"; glue flagged "Egg (Large)" and "Egg (Medium)". Preventing duplicates is cheap; merging touches every module. Refusing would block real differences (salted vs unsalted).
- **Given up:** an extra step when a new food really is different; combined foods ("Salt and pepper") aren't caught.
- **Affects:** B15, B12.

## 2026-12-19: A barcode can add several packages (superseded by "every barcode of a packaged product has an amount")
- **Decision:** each barcode says how many packages one scan adds (default 1), so a multipack's outer barcode adds all of them.
- **Alternatives:** a separate product for the multipack; scanning each item inside.
- **Why:** Grocy stores an amount per barcode, and the author's data uses it (12 on three barcodes). A separate multipack product would split one food's stock in two; inner items often have no barcode of their own or aren't reachable without unpacking.
- **Given up:** one more field to set when a new barcode is a multipack; Open Food Facts doesn't say how many items a multipack holds, so the household confirms it once.
- **Affects:** B3, D1, D3.

## 2026-12-19: Foods can be marked "not stocked"
- **Decision:** a food such as tap water or ice can be marked as never kept in stock. It counts as always available, is never deducted or bought, and can't be scanned in. It's a per-food mark, not inherited.
- **Alternatives:** treat water as optional in every recipe; keep a permanent fake package of water; Tandoor's "ignore shopping" flag, which hides a food from shopping but still treats it as stock.
- **Why:** without it every recipe with water shows "missing 1" and puts water on the shopping list. The author's glue service had to add exactly this (water, boiling water, ice as "staples"). Salt, oil and pepper are not in this group: they run out and belong in stock, kept stocked if needed.
- **Given up:** one more setting per food, and no inheritance, so each such food is marked once by hand.
- **Affects:** B9a, D, E8, G2.

## 2026-12-19: Piece weights pre-filled; spoons built in; no cups (piece weights superseded by [one average unit weight](#2026-12-24-a-food-has-one-average-unit-weight-and-nothing-is-typed-in-pieces))
- **Decision:** named portions (1 large egg, 1 clove, 1 medium onion) are pre-filled from USDA FoodData Central's portion weights, like densities. Teaspoon (5 ml) and tablespoon (15 ml) are built-in measures for every food, converted through density. Cups, ounces and pinches aren't measures.
- **Alternatives:** households type each food's portions (the earlier B7); per-food spoon portions (Tandoor's food-specific conversions); accept cups and pinches as measures.
- **Why:** in the author's current system 26 of 45 recipes can't be calculated, mostly because 82 ingredient lines use spoons, cups or pieces with no gram weight. Typed-in portions didn't happen there, and published data shouldn't depend on being typed. Spoons are standard metric volumes, so one definition serves every food. Cups and ounces break the metric-only rule, and a pinch has no agreed size.
- **Given up:** recipes copied from US sources must be converted to grams or spoons when typed in. USDA's portion names are English and US-sized ("1 medium onion"), so they're translated for display and may not match local produce sizes until the household edits them.
- **Affects:** B7, B7a, B8, B11, E1.

## 2026-12-19: One stored meaning per nutrient, converted on the way in
- **Decision:** nutrient values are stored one way whatever the country: energy in kcal, salt (not sodium), carbohydrate **excluding** fibre. Source adapters convert US-style "total carbohydrate" by subtracting fibre, sodium to salt (× 2.5), kJ to kcal; a value that can't be converted (fibre unknown, per-serving values without a serving weight) is a data gap, never used as it is. kJ is a per-person display choice.
- **Alternatives:** store each value as the label gave it, with a basis flag, and convert when calculating; store both total and available carbohydrate.
- **Why:** mixing the two carbohydrate definitions silently makes recipe and day totals wrong by the fibre content, which is exactly the kind of quiet error the strict principle rules out. Converting once at the edge keeps every calculation, snapshot and module simple.
- **Given up:** products whose source gives total carbohydrate but no fibre have no carbohydrate value until someone adds fibre. The EU definition is the stored one, so US users see carbohydrate that differs from their labels by the fibre (the app says so).
- **Affects:** L11, B3, B4, B5, E4.

## 2026-12-19: Densities are pre-filled from databases; a category never mixes g and ml without one (recipe lines and categories: superseded by [the assumed density](#2026-12-29-a-food-with-no-density-counts-as-1-gml-give-or-take-15))
- **Decision:** every food's density is filled automatically from food databases (USDA FoodData Central portion weights, public domain; the FAO/INFOODS density table only if its licence allows), shown with its source and editable. If a product in a mixed g/ml category still has no density, it's left out of the category's range and stock total and listed as a data gap.
- **Alternatives:** density optional and typed by the user (the earlier B8); show two ranges, one per unit; assume 1 g per ml.
- **Why:** densities are published for nearly every food, so the user shouldn't have to find them. When none is found, leaving the product out is correct; assuming 1 g/ml would be quietly wrong (oil 0.92, honey 1.4) and break "never makes up values".
- **Given up:** a category's range can be incomplete until a density is found or entered. Matching foods to density entries can pick a wrong match, which the shown source makes checkable. The FAO table's licence (published 2012, before FAO's open licence) must be confirmed before it ships.
- **Affects:** B5, B8, B11, D4.

## 2026-12-19: Nothing extra for outlier products in a range
- **Decision:** no setting to leave a product out of its categories' ranges.
- **Alternative:** a per-product "don't count in category ranges" switch.
- **Why:** keeps the rules simple. A household can put an odd product (a sugar-free bar) in its own sub-category, or make recipes more specific.
- **Given up:** one unusual product can make a whole category's range wide until the household reorganises it.
- **Affects:** B5.

## 2026-12-19: Products and categories, matching Open Food Facts
- **Decision:** the barcoded things you buy (or loose ones) are **products**; collections of products or other categories are **categories**; **food** means either.
- **Alternatives:** "products and foods", "items and products".
- **Why:** Open Food Facts uses the same two words for the same two ideas, so imported data and the app use one vocabulary.
- **Given up:** "category" sounds like a label rather than something you cook with ("200 g of Chocolate"). Gramstock's categories also differ from Open Food Facts': each household defines its own, and they carry nutrition ranges.
- **Affects:** all of B; terminology everywhere.

## 2026-12-19: Loose foods are products, with exact nutrition (barcode part superseded by [loose products can have barcodes](#2026-12-21-a-loose-product-can-have-barcodes-scanning-one-asks-for-the-amount))
- **Decision:** loose foods with no brand count as products, with one exact set of nutrients from USDA or Open Food Facts. This covers fruit and veg sold loose, meat and fish from the counter, deli cheese, bakery bread, bulk-bin dry goods, home-grown food, and supermarket packs with a weighed price label.
- **Alternative:** treat them as categories, with a range or an estimate.
- **Why:** not recorded.
- **Given up:** foods that vary a lot (mince at 5% vs 20% fat, different deli cheeses, bakery bread) show one exact value that may not match what was bought. A household that cares can make the variable food a category with a product for each variant ("Beef mince" containing "5% mince" and "20% mince"), and the range rule then applies.
- **Affects:** B1, B4.

## 2026-12-19: A category's nutrition is a min–max range from what's in stock
- **Decision:** each nutrient of a category is shown as the minimum to maximum across the products in it that the household has in stock, falling back to all known products in it, then a USDA entry. The range carries through recipes, plan totals and target checks.
- **Alternatives:** a single "typical" value (an average, a purchase-weighted average, or one representative product).
- **Why:** a range shows the uncertainty honestly and is still useful. It lets the user decide whether to make a recipe more specific to get exact numbers.
- **Given up:** today's and future numbers move as stock changes (past days are saved: see [nutrition-and-planning.md](nutrition-and-planning.md#2026-12-19-past-days-are-saved-as-they-were-never-recalculated)). One unusual product can make a range wide.
- **Affects:** B5, B5a, E1a, E4, F6, F6a, F11, H1.

## 2026-12-19: Categories nest freely, with several parents (dates and shelf life [no longer flow down](stock.md#2026-12-28-a-product-picks-one-named-shelf-life))
- **Decision:** categories nest to any depth, and any food can belong to several categories. Settings flow down the tree; when two categories at the same distance disagree, the household picks the winner.
- **Alternative:** Grocy's single parent/child pair.
- **Why:** real foods belong to several groups ("Dark chocolate" sits under both "Chocolate" and "Baking"), and recipes and shopping need to refer to any level.
- **Given up:** inherited settings can conflict, so the household sometimes has to choose which one wins.
- **Checked against real use (2026-12-19):** the author's Grocy and Tandoor data never nests deeper than one level or gives a food two parents. Kept anyway: deeper nesting was wanted but Grocy didn't allow it, and Tandoor's food tree was never tried, so the data shows the old apps' limits rather than the need.
- **Affects:** B2, B6, B10.
