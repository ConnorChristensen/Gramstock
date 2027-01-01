# E. Recipes and nutrition

Part of the [Gramstock product requirements](../../prd.md). Priority: **M** = must have at launch, **L** = later, and [re-checked before building](../../contributing/docs.md#requirements). **For** names the [personas](../../personas/README.md) a requirement serves.

## Who it's for
The [organiser] enters and cooks recipes. Finished weights, ranges and per-nutrient calculation exist so a [nutrition tracker]'s totals are honest, at the level of accuracy they choose.

## Requirements

### E1. A recipe
**M** · For: [Organiser]

A recipe has a name, a **type**, steps, an image, time and tags (meal slot). A step may have **named timers**, such as "Simmer, 40 minutes": at most 20, each from 1 second to 7 days, started while cooking (E11). The type is one of **Main, Side, Snack or Ingredient** (something made to go into other dishes, such as a sauce): it is required when the recipe is saved, except that a pasted recipe starts with none (E9a) ([decision](../../decisions/recipes.md#2026-12-28-a-recipe-and-a-template-have-one-type-chosen-when-saved)). **No servings field**. **Each step holds the ingredients that go in at that moment**, in order, and a step may have none ("simmer for 40 minutes"); the recipe also lists all its ingredients together, each food once with its amounts added up (5 ml of water in one step and 100 ml in another are listed as 105 ml, optional amounts included), in the order first used ([decision](../../decisions/recipes.md#2026-12-26-the-recipes-ingredient-list-names-each-food-once)). A pasted recipe not yet converted lists its lines as pasted (E9a). An ingredient is **any food from the food list, at any level** (a specific product, or a category like "Chocolate"), **or another recipe**, with an amount in g or ml, or in spoons (B7a). For a food with an average unit weight (B7), the amount is followed by about how many units it is ("150 g, about 3").

On a recipe's page, choosing an ingredient opens its product or category without leaving the recipe, beside the recipe on a wide screen and over it on a phone. Two tabs, opening on the first: **Stock**, its details as in the stock view (D13), with the same actions, a category counting everything inside it; and **Food**, the food's own form ([B17](../b-foods/prd.md)), where it can be changed and saved. Without the stock module there is the form alone ([decision](../../decisions/recipes.md#2026-12-24-an-ingredient-opens-its-food-and-stock-beside-the-recipe)).

### E1a. Generic ingredients
**M** · For: [Organiser], [Nutrition tracker]

Using a category is always allowed. The category's **min–max range** (B5) is carried into the recipe, so the recipe's nutrition per 100 g is a range too: its minimum uses every generic ingredient at its minimum and its maximum uses them at their maximum (e.g. "390–440 kcal/100 g, 6–8 g protein"). The recipe says which generic ingredients the range comes from and how much each adds ("Chocolate, 200 g: up to 50 kcal/100 g of the range"). This is how the uncertainty is shown, without blocking anything.

### E1b. The user decides how specific a recipe is
**M** · For: [Organiser], [Nutrition tracker]

The app never prompts to make a recipe more specific. To narrow a range, the user edits the ingredient to a narrower category or a product, whenever they choose. Once every ingredient is a product (or a sub-recipe made of products), the recipe's nutrition is a single exact value. How closely they follow the recipe when cooking is also theirs: cooking **never changes the recipe**, nor its nutrition. What was really used (F8) decides the nutrition of the batch that was cooked, so logging asks which product only where more than one in stock fits ([decision](../../decisions/recipes.md#2026-12-29-what-was-used-decides-a-batchs-nutrition)).

### E1c. Ingredients without an amount
**M** · For: [Organiser], [Nutrition tracker]

**Ingredients without an amount** ("salt to taste", "oil for frying", "water for boiling") are allowed, but only when marked so explicitly; an ingredient with neither an amount nor that mark is refused, except a pasted line still waiting for its amount (E9a). They're listed in the recipe and need to be in stock for cookable now (E8), but they are never deducted, never added to shopping from the plan (G2), and **left out of the recipe's nutrition and finished-weight estimate**. The recipe's nutrition says which ingredients it leaves out ("excludes: salt, to taste"), and so do the accuracy notes (F11) of any day that eats it.

### E2. Finished weight
**M** · For: [Organiser], [Nutrition tracker]

A recipe has a **finished weight**: weighed **once** by the household and saved on the recipe. It can be updated any time, but the app never asks again on later cooks. Saved **container weights** ("big pot 1,840 g") can be subtracted when weighing it in the pot. While the weight is estimated, the cook confirmation (F8) can save what was made as the finished weight, with a tick ([decision](../../decisions/recipes.md#2026-12-24-a-cook-can-save-the-finished-weight-with-a-tick)).

### E3. Estimated finished weight
**M** · For: [Organiser], [Nutrition tracker]

Until it's weighed, the finished weight is the sum of the ingredients, optional ones included, marked **"estimated"**, with a one-time hint to weigh it next time it's cooked. Recipes marked "no cooking" (salads, sandwiches) always use the ingredient sum. A pasted recipe that isn't converted yet has neither (E9a).

### E4. Nutrition per 100 g of finished dish
**M** · For: [Nutrition tracker]

Nutrition **per 100 g of finished dish** = the ingredients' nutrients ÷ the finished weight. **Optional ingredients count,** as cooking takes them out of stock too (F8). Calculated live, through sub-recipes, and updated (for today and future plan entries; past days keep their saved values, F10) when a product, a category, a recipe or the stock behind a generic ingredient's range (B5) changes. A range from any generic ingredient carries through as a min–max. **A batch's nutrition is worked out from what was used and saved when it's cooked** (F8), so its leftovers keep it (D12); the saved values are deleted once the leftovers are gone and every day that ate them has been saved.

The recipe's page also shows it **for the whole recipe**: a second tab of the nutrition card gives what all of the batch being looked at holds, so what it makes at that multiplier (E7) at the same nutrition per 100 g ([decision](../../decisions/nutrition-and-planning.md#2026-12-30-a-recipes-nutrition-is-also-shown-for-the-whole-batch)). Per 100 g is shown first.

The nutrition card of a recipe and of a template (E12) has a **pie chart of each macro's share of the energy**: carbohydrate and protein at 4 kcal a gram, fat at 9, a range at its average. Each slice's colour also marks its row. With a macro that some ingredient has no value for (E6), there is no chart and the card says which, as the shares would be wrong ([decision](../../decisions/nutrition-and-planning.md#2026-12-31-the-nutrition-card-charts-each-macros-share-of-the-energy)).

### E5. Recipes nest
**M** · For: [Organiser]

**Recipes nest arbitrarily:** a recipe can use the finished output of **any number of other recipes**, which can themselves use others, **to any depth** (lasagne ← tomato sauce ← vegetable stock). **Loops are refused**, including loops through categories: a recipe can't use, at any depth, a category that contains its own output or the output of any recipe that uses it. If a later change to categories creates such a loop, every recipe in it shows an error naming the loop and can't be calculated, planned or cooked until the loop is removed. Nutrition, including any min–max range, flows up through every level. When cooking, each sub-recipe amount comes from its leftovers in stock if there are any, otherwise from its own ingredients scaled to the grams needed, level by level. The confirm step shows the whole tree.

### E5a. A recipe's output in categories
**M** · For: [Organiser]

**Every new dish starts with the "Leftovers" shelf life** (C2), so that dates are set for leftovers once ([decision](../../decisions/recipes.md#2026-12-28-a-new-dish-gets-the-leftovers-shelf-life)). The app makes it the first time, named in the household's language ("Leftovers", "Restjes"), as **use by** and with no lengths, the only shelf life made without one (C2): until the household sets one, saving leftovers asks for their date. The household can rename it, and give a dish another shelf life; if it is deleted, the next dish makes a new one.

A dish can be in categories like any product (e.g. "Tomato sauce (homemade)" inside "Pasta sauce"), so a recipe asking for "Pasta sauce" can be satisfied by jarred sauce or homemade leftovers. The dish's categories are set on its own page in the food list, which the recipe links to, and so is its shelf life (C2), which its categories never change.

### E6. Each nutrient on its own
**M** · For: [Nutrition tracker]

**Each nutrient is calculated on its own.** A recipe's kcal is complete when every ingredient (with an amount, E1c) has kcal, even if one lacks fibre. **An ingredient without a value never hides a nutrient, and never counts as zero:** the nutrient is shown as a range that is certain to hold the true value, from the known part to the known part plus the most the ingredient could add ([decision](../../decisions/nutrition-and-planning.md#2027-01-01-a-missing-value-counts-as-the-most-it-could-be)). *Example:* 1 g of oregano without values, in a 400 g dish with 12 g of protein known per 100 g, gives 12 to 12.25 g.

**The most a food can add,** per 100 g of it:
- **Energy:** 900 kcal, that of pure fat.
- **Sugars:** its carbohydrate. **Saturated fat:** its fat. Where that is missing too, the most that could be.
- **Protein, carbohydrate, fat, fibre and salt:** 100 g less those of the five that are known. A margin of 5 g is added, as labels are rounded: with 10 g protein, 70 g carbohydrate and 1 g fat, at most 24 g is fibre.
- **Grams of fruit and vegetables** (I3): 100 g.

**A food in ml** is bounded by its weight, as 100 ml of syrup weighs more than 100 g: by its density (B8), or 1.5 g/ml without one. The assumed density (B8a) isn't used for this. Energy stays at most 900 kcal per 100 ml.

**A category** is bounded only when neither its products nor its defaults give a value (B5a, B5b); a product without one is left out of its range (B5).

The nutrition card **names the foods without a value and says how much each could add**, the largest first, so it is clear which are worth filling in. This is kept apart from what generic ingredients add (E1a). However wide the range, it is shown. It doesn't cover ingredients without an amount, or an estimated finished weight (E3), and the card says so where there is one.

A missing density never makes an ingredient's nutrition unknown: its amount uses the assumed density (B8a), so its nutrients count as a range. **When the recipe can't be calculated at all** (a loop, E5, no ingredients, or a pasted ingredient with no weight yet, E9a), its nutrition is unknown, and it says exactly which ingredient is missing what.

### E7. Scale a recipe
**M** · For: [Organiser]

**Scale by a multiplier** of the recipe's amounts ("2 x", "0.5 x"): every ingredient scales by it, and the page says what that makes ("Makes 3,000 g"). The buttons go by whole numbers and stop at 1; any number above 0 can be typed. A multiplier is not a portion: nothing is stored or counted in portions, and recipes with "no cooking" (E3) scale the same way ([decision](../../decisions/recipes.md#2026-12-29-a-recipe-is-scaled-by-a-multiplier)).

### E8. Cookable now
**M** · For: [Organiser]

Filter by **cookable now** (stock covers every ingredient amount for the planned batch), **missing 1**, **missing 2**, by type, and by slot tag; per ingredient show the amount needed beside what is in stock ("500 g / 300 g"), marked when there isn't enough; optional ingredients don't count, and an ingredient without an amount (E1c) only needs to be in stock. **An expired package** (past its use by, C1) doesn't count as in stock here; an overdue one does. **A sub-recipe** (E5) that isn't in stock, or not enough of it, counts through its own ingredients for the rest, level by level, so only the foods that are really missing are listed. The sub-recipe's line says which it is: "the rest can be made", or what is missing to make it. **Stock that can't be counted** because it is measured the other way (a product in ml inside a category in g) is an error on the recipe's page, naming the food and those products, with the way to the food's form to set a density (B8).

**A template** (E12) is cookable now when every part has at least its minimum of different allowed foods in stock, each covering one person's grams. A part with a minimum of 0 asks for nothing, so a template of only such parts is cookable. One food doesn't serve two parts with the same grams. Two foods of one part come from **different products**: "Spinach" and "Leafy greens" with only spinach in the house fill one place, not two ([decision](../../decisions/recipes.md#2026-12-24-a-parts-foods-come-from-different-products)). Expired packages and recipes count as above. One that falls short names the parts ("Missing 1: Protein") ([decision](../../decisions/recipes.md#2026-12-24-a-template-is-cookable-now-when-every-part-can-be-filled)).

### E8a. Warning when a recipe relies on food past its date
**M** · For: [Organiser], [Member]

**A recipe warns only when it relies on food past its date:** the packages still in date, frozen ones included, don't cover this batch, and one past its date would have to fill the gap. An old package that isn't needed causes no warning. The warning names each such food and says which kind of date passed (C1): **overdue** (past its best before: check it) or **expired** (past its use by: bin it). It shows on the recipe's page, in cook mode (E11) and in the cook confirmation (F8), not in the recipe list. Before cooking starts, the app asks whether to use each such package ([D7a](../d-stock/prd.md)).

### E11. Cook mode
**M** · For: [Organiser], [Member]

**Start cooking** on a recipe first asks about food past its date, if the recipe relies on any (D7a), then opens cook mode for the batch being made ("Making about 1,500 g", scaled as in E7). First the ingredients to gather, listed together as in E1, each with its amount and a note from stock where it helps ("300 g in the freezer"), ticked off one by one, or all at once with "Got everything". Then the steps in order, each with its own ingredients (E1) to tick as they go in, each step marked done in turn. Cook mode never changes stock: **Cooked** opens the cook confirmation (F8), and stock changes only when that is saved. "Stop cooking" leaves without changing anything.

A step's timers (E1) are started from the step, and as many run at once as are started. Each shows its name, its step and what is left, and can be paused, given a minute more or removed, with a moment to undo that. One whose time is up comes first, counts how long ago, is marked red and is announced to a screen reader; "Stop" removes it. They are listed beside the steps on a wide screen; on a narrow one a strip names the next one and opens the list. Times are never scaled (E7). Timers are read off the clock, so they are right after the screen has slept, and survive a reload. They belong to the browser tab: they make no sound, don't run with the app closed, and end with "Stop cooking" or saving the cook ([decision](../../decisions/recipes.md#2026-12-31-a-steps-timers-are-saved-with-the-recipe-and-run-only-in-the-browser)). Templates have none.

### E12. Template recipes
**M** · For: [Organiser], [Nutrition tracker]

A **template** says what a meal is made of, and the app picks the foods from what is in the house each time it is used ("Korean rice bowl": rice, a protein, two vegetables, a sauce, garnishes). A template has a name, a type as a recipe's (E1) and **parts**, which the screens call **groups** ([decision](../../decisions/recipes.md#2026-12-28-a-templates-parts-are-groups-of-categories-products-and-recipes)). Each part has:

- **a name,** required; the first thing added fills it in if it is empty;
- **what it may use,** as rows in any mix: **categories** ("Basmati rice" is any basmati in the house), products and recipes (a homemade sauce, E5). A category that holds categories folds open to **ticks**: what is directly inside it, products too, and one level further where that is a category holding categories, shown as a heading that ticks all under it. All are ticked when the category is added, and at least one has to stay. A category that holds only products has no ticks: it is any of them. A food put in the category later appears unticked, while a ticked category takes in its own new products; one moved out stays ticked, and the editor says so until it is unticked. No food is in a part twice, also not as a product inside a category the part allows;
- **how many** of its foods go in one bowl, as **a minimum and a maximum** ([decision](../../decisions/recipes.md#2026-12-28-a-part-says-how-many-as-a-minimum-and-a-maximum)). Both can be left out ([decision](../../decisions/recipes.md#2026-12-29-a-parts-minimum-and-maximum-can-be-left-out)). The minimum is what a bowl must have: 0 or more, and no more than the foods the part allows; left empty, it is 0. From there up to the maximum, only what is in the house is added, and with no maximum all of it is. A maximum is 1 or more and at least the minimum; it may be more than the foods the part allows now, and a bowl then takes what there is. A new part has a minimum of 0 and no maximum;
- **an amount for each row,** where one person's bowl starts: a whole number above 0, **in the unit of whichever food is picked** (30 is 30 g of gochujang or 30 ml of soy sauce). Every tick in a category has its row's amount. A new row starts with the amount of the row above it;
- what to do with it ("Fry it and lay it on top").

A part with a **minimum of 0** is optional: it is left out when none of its foods is in the house. **The minimum of every part is filled before any part gets more,** so an extra never takes what another part needs. Templates are listed with the recipes and marked as templates. A template is changed and deleted in its editor, which says what is still to be put right as it is typed and keeps Save off until it is. A template is used by planning a meal from it (F14); changing it leaves meals already planned as they are.

**A template's page** opens from its name in the list. It shows ([decision](../../decisions/recipes.md#2026-12-25-what-a-templates-page-says-about-the-house)):

- **a multiplier** of the amounts, 1x being one person's bowl: any number above 0, with buttons to the next whole number up or down, never below 1x;
- **each part** with how many foods it takes ("choose 2", "choose 1 to 3", "up to 3, optional"), how many there are to choose from, and those foods: the ones in stock, never stocked, or a recipe's dish that can be made, each with its amount beside what there is, and its date when that is within 7 days. Food there isn't enough of, frozen, overdue or expired is marked; expired food never counts. Whether a part can be filled follows "cookable now" (E8), at the multiplier. A part that allows **one food of its own name** has nothing to choose, so it is that food's row alone, shaded as the headings are, listed even when there is none ([decision](../../decisions/recipes.md#2026-12-27-a-part-of-one-food-is-shaded-as-a-heading));
- **the steps,** one for each part: what goes in, and what to do with it. Foods with one amount between them are one line ("130 g Protein, choose 1"); where amounts differ, each food is listed with its own.

A food opens beside the page as on a recipe's page (E1). From here the template is edited or added to the plan (F14).

### E9a. Paste a recipe
**M** · For: [Organiser]

**Paste a recipe as text:** its name, ingredients and steps, imperial units included; the first way to import, before web pages (E9). Its type is not asked for: it has none until it is saved in the editor (E1). **Nothing is converted:** a step keeps its text, °F and inches too, and a person types the grams or ml.

- **Each line is an ingredient.** A line ending in a colon with no number ("For the sauce:") is a heading: it is left out, and counted under the box ("1 heading left out").
- **Blank lines separate steps.** With no blank line anywhere, each line is a step. The count under the box shows what came of it.
- **The recipe is previewed before it is imported,** as its page will show it ([decision](../../decisions/recipes.md#2026-12-26-the-paste-screen-previews-the-recipe)).
- **Each ingredient goes in the first step that names it,** and one no step names goes in the first step.
- **A food is found by its name only.** A line that matches none waits for a person to choose, and the choice isn't remembered for the next recipe.
- **An amount is filled in only when it can be read as it stands:** g, kg, ml or l, matching the food's own measure. It may stand before the name ("250g flour"), after it ("Flour 160g") or in brackets ("Butter (14g)", "2/3 cup sugar (87g)"). Anything else is left empty, never guessed: cups, spoons, ounces, pieces, "200-250 g", or grams of a food measured in ml.
- **A bracket is read only when it is surely the line's total:** it holds the line's one metric amount, and the line counts no more than one of something ("2 eggs (60g)" may mean each) and no can, bunch or other thing the food comes in.
- **A name with a number in it stays a name:** "Pizza flour 00" has no unit, and a line that is a food's whole name ("7 Up") is that food.
- **What a food is counted in goes in the note** (bunch, clove, head, cube), as do "to taste" and "garnish".
- **"Salt, to taste"** is a line waiting for its amount like any other, with "to taste" in its note. It needs one before the recipe can be cooked, or is taken out.
- **Until every ingredient has a food and an amount, the recipe is incomplete,** marked "Not converted". It can be read, edited and planned; it can't be cooked. Foods and amounts are given on the Convert page (E9c) or in the recipe's editor, both beside the pasted line.
- **Meanwhile nothing is calculated from it,** as from a recipe with no ingredients: its finished weight is unknown (not estimated, E3), its stock can't be checked yet, it is never cookable now (E8) and its nutrition is unknown (E6). Inside another recipe (E5), its dish counts only from stock.
- **The original is kept:** the whole pasted text, never changed, and on each ingredient and step the line it came from, which the recipe and its editor can show. It and the steps as pasted are the only places imperial units appear (J5).

([decision](../../decisions/recipes.md#2026-12-24-pasting-a-recipe-comes-before-web-import-and-a-pasted-recipe-is-incomplete-until-converted-suggested-weights-put-off-by-converting-nothing-at-first), [decision](../../decisions/recipes.md#2026-12-26-pasting-converts-nothing-at-first), [decision](../../decisions/recipes.md#2026-12-26-a-pasted-line-is-read-as-far-as-it-says-and-no-further))

### E9b. Convert a pasted recipe for the user
**L** (re-check before building) · For: [Organiser]

Gramstock does the converting of a pasted recipe (E9a) that a person otherwise does by hand. °F and inches in the steps become °C and cm.

- **Suggested weights:** cups (240 ml) and spoons through the food's density, or the assumed 1 g/ml (B8a); ounces exactly; pieces through the average unit weight (B7). A recipe not yet converted is planned with them, and its finished weight is their sum, marked "estimated" (E3).
- **They are filled in on the Convert page** (E9c), to be confirmed or replaced. When every weight can be suggested, **Auto-convert** accepts them all at once.

### E9c. Convert a recipe as it is measured out
**M** · For: [Organiser], [Member]

One page takes an imported recipe from its original measurements to grams and millilitres, without the recipe editor. It is for a pasted recipe that isn't converted (E9a) and for one that AI converted and nobody has verified ([K7](../k-ai-helpers/prd.md#k7-import-a-recipe-with-ai)).

- **Each line shows the original measurement and a box for the g or ml.** An AI recipe's box holds the amount AI worked out, to confirm or correct. A pasted one's is empty unless the line itself states the amount (E9a). A line with no food asks which food it is, and can add one.
- **A tick on each line** helps the person keep their place while measuring. Nothing checks that everything was ticked or measured out.
- **Start cooking waits until every line has a food and an amount.** It then saves them and opens cook mode. Missing nutrition never holds it up (E6).
- **Finishing the page converts a pasted recipe, and verifies an AI recipe.** Nothing else verifies one: not saving it in the editor.
- **It opens** from "Convert" on a pasted recipe, "Check and cook" on an unverified one, and a planned meal's Cook button for either, which goes on with that meal. It shows the recipe's own amounts (1x); cook mode scales them (E7).
- **A weight typed for a volume can set the food's density** (B8): 165 g for ¾ cup is 0.92 g/ml. A food with none gets it, and the line says so. If it differs from the food's own by more than 5 %, the page asks whether to update or keep that. An amount left as AI gave it never sets one. On a pasted recipe this waits for E9b, which reads its cups and spoons.
- **An amount 3 times more or less than AI's** is let through with a warning to check the scale.

([decision](../../decisions/recipes.md#2026-12-30-one-convert-page-for-every-imported-recipe-and-finishing-it-verifies))

### E9. Import from a web page
**L** (re-check before building) · For: [Organiser]

Import a recipe from a web page (structured recipe data, no AI), which then goes on as a pasted recipe does (E9a).

### E10. Share a recipe
**L** (re-check before building) · For: [Organiser]

Share a recipe as a link or file with another household.

## To watch in real use
1. **Finished-weight drift (E2):** does a recipe's finished weight drift between cooks? Likely causes: a different batch size (evaporation depends on the pot and the time, not the amount, so scaling a batch scales its weight imperfectly), unweighed water (boiled rice, drained pasta), or a different pot or lid. For now the user updates the weight by hand. Revisit if it proves to be a problem in real use.

## Open questions
1. **For E9b: how does planning treat a pasted ingredient that has no suggested weight** (no matching food, or pieces of a food with no average unit weight)? The recipe can be planned, but its nutrition, the stock check (F9) and shopping (G2) have no amount for that line.

[organiser]: ../../personas/generic/organiser.md
[member]: ../../personas/generic/member.md
[nutrition tracker]: ../../personas/generic/nutrition-tracker.md
[host]: ../../personas/generic/host.md
