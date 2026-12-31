# Decisions: Recipes and cooking

Recipes, finished weights, sub-recipes, cooking and batches ([E](../features/e-recipes-and-nutrition/prd.md)). Part of the [decisions log](README.md). Newest first.

---

## 2026-12-31: A step's timers are saved with the recipe, and run only in the browser
- **Decision:** a step holds its timers, each a name and a length in seconds, in one column of the step ([E1](../features/e-recipes-and-nutrition/prd.md#e1-a-recipe)). A running timer is kept by the browser tab that started it, as cook mode's ticks are, and never reaches the host.
- **Alternatives:** a table of timers; one time per step, without a name; times read out of the step's text; timers run by the host, with notifications.
- **Why:** timers are only ever read and written whole with their step, so a table adds rows and joins for nothing. A step can have two things on at once, which names tell apart. Reading times out of text is a guess. A timer is for the person at the stove with cook mode open; running it on the host needs push messages, which the web app has none of.
- **Given up:** a timer makes no sound, and is silent with the screen off or the app closed. Another device doesn't see it.
- **Affects:** E1, E11, `recipes_step`.

## 2026-12-30: One Convert page for every imported recipe, and finishing it verifies
- **Decision:** pasted recipes and those imported with AI are converted on the same page, a line at a time, with the original measurement beside a box for the g or ml ([E9c](../features/e-recipes-and-nutrition/prd.md#e9c-convert-a-recipe-as-it-is-measured-out)). It needs no suggested weights. "Start cooking" waits until every line has a food and an amount, and pressing it converts or verifies the recipe. The ticks are only for the person.
- **Alternatives:** (1) **A check screen of its own for AI recipes.** (2) **The recipe editor for pasted ones.** (3) **Wait for suggested weights (E9b).** (4) **Verify only when every line is ticked.** (5) **Start cooking with weights missing.**
- **Why:** both jobs are the same: read the original, weigh it, type the number. The editor can do it, but its steps, order, types and pickers are in the way with a bowl on the scale. The app can't know what was really measured, so a rule on ticks would only be busywork that looks like a check. With an amount on every line, "converted" means one thing, and stock and nutrition leave nothing out.
- **Given up:** a recipe counts as verified though someone pressed the button without weighing. A pasted recipe can't be cooked in a hurry with a line left open.
- **Affects:** E9a, E9b, E9c, K7, B8.

## 2026-12-30: An amount after the name or in brackets is read too
- **Decision:** a metric amount is filled in when it follows the name ("Flour 160g") or stands alone in brackets ("Butter (14g)"), as well as before the name. A bracket is read only when it holds the line's one metric amount and is surely the total (E9a).
- **Alternatives:** read only what stands before the name; read every bracket; leave these lines to an AI helper.
- **Why:** the line states the amount, so this is reading, not converting. It is free, private and works for every household. A name that can't be split from its amount also finds no food. A bracket beside "2 cans" is often the size of each, so reading it would fill half the amount unnoticed, and a wrong amount is worse than an empty one.
- **Given up:** "2 cans (400g)" and "2 eggs (60g)" are typed by hand even where the bracket was the total.
- **Affects:** E9a; adds to [a pasted line is read as far as it says](#2026-12-26-a-pasted-line-is-read-as-far-as-it-says-and-no-further).

## 2026-12-29: Logging a template asks what went in
- **Decision:** a template logged asks, group by group, which food was used, and fills in only a group that can be just one food. A food picked this way has its amount typed; one filled in starts at one person's. A group's counts aren't enforced. The meal gets a recipe of its own, as one planned from the template does. A bowl already planned is not matched: it is cooked from the plan.
- **Alternatives:** fill the groups as planning does (F14), for the person to change; refuse a meal that breaks a group's minimum or maximum; mark a planned bowl of the same template as cooked.
- **Why:** planning suggests what to eat, but logging records what was eaten, and a suggestion saved unread becomes a wrong record. A minimum can't change what happened. A planned bowl already says its foods, so its own Cook button asks less.
- **Given up:** more taps than accepting a filled bowl, and amounts to type. A bowl planned and then logged by its template is on the plan twice.
- **Affects:** E12, F14, F15, `recipes_recipe.from_template_id`.

## 2026-12-29: A meal logged by name has a recipe of its own
- **Decision:** a meal that is neither a recipe nor from a template gets a recipe of its own, made of the foods that went in, as a meal from a template has (F14). It isn't listed, picked or counted as cookable, and is deleted when its meal is removed or its cooking undone. Its dish is named with the day. Someone has to have eaten some of it, and it needs the planner, as the meal is where it is found again. The date of its leftovers is typed.
- **Alternatives:** a new kind of plan entry that holds foods itself; a recipe in the household's list, to be kept or deleted by hand.
- **Why:** such a meal needs foods, nutrition worked out from them, leftovers, saved days and undo, all of which a recipe already has and a new kind of entry would repeat. A list filled with one-off meals would bury the recipes people cook again. A meal nobody ate would leave a recipe nothing shows.
- **Given up:** the meal can't be cooked again by its name; a dish worth repeating is written down as a recipe. Food nobody ate can't be logged by name, only added to stock.
- **Affects:** F8a, F15, `recipes_recipe.of_meal`.

## 2026-12-29: What was used decides a batch's nutrition
- **Decision:** logging a cook says what was used, filled in from the recipe: amounts and products can be changed, a food swapped or left out, and others added. It asks which product only where more than one in stock fits a category ingredient; with one, it is filled in. What was used is what is taken from stock and what the nutrition of that batch and its leftovers is worked out from. The recipe and its figures never change.
- **Alternatives:** never ask and let stock pick; let what was used change stock only, and keep the recipe's figures for the batch; save a swap back into the recipe.
- **Why:** the person knows what went in at the moment of cooking, and history built from it is exact where the recipe could only give a range. Asking only where the answer isn't already known keeps it to a tap or two. A recipe is what is meant to be made, not what happened once.
- **Given up:** a question on a cook where two kinds of something are in the house; two batches of one recipe can have different figures, and the recipe's own says neither.
- **Affects:** D7, E1b, E4, F8, F15, `nutrition_cook_value`.

## 2026-12-29: Logging a meal is one page, and stock changes when it is saved
- **Decision:** one page, Log a meal, is both the cook confirmation and the way to log a meal that wasn't planned. It takes from stock when saved, also for a meal not yet eaten. A batch nobody ate is cooked and kept as leftovers without a new meal on the plan; a planned meal stays, marked cooked. The finished-weight tick stays under "How much was made", and food past its date is asked about before the page opens (D7a).
- **Alternatives:** a confirmation on the recipe and a separate logging form; deducting a logged meal only when it is later marked cooked; a meal on the plan that nobody eats.
- **Why:** both say the same things about the same event, and two screens would drift apart. A meal is logged once it has been made, so waiting to deduct would leave stock wrong. A meal nobody eats counts for nobody.
- **Given up:** a day can't be set up at its start by logging it; that is planning (F1). Food cooked ahead shows on the day's plan only if someone ate some.
- **Affects:** F8, F15, D7a.

## 2026-12-29: A recipe is scaled by a multiplier
- **Decision:** a recipe's page scales by a multiplier of its amounts, with what that makes beside it, not by a target weight. The buttons go by whole numbers and never below 1; any number above 0 can be typed. It is the same on a recipe with no cooking, whose amounts stay grams.
- **Alternatives:** a box for the target weight; the box for cooked recipes and a multiplier of 1x to 6x for the rest; portions on a recipe with no cooking.
- **Why:** "double it" is how cooking is scaled, and one control for every recipe is one thing to learn. A template's page scales the same way. Portions would be the only thing in the app not in grams.
- **Given up:** "make 2 kg" takes working out, or typing 1.33.
- **Affects:** E7, E11, F8.

## 2026-12-28: A recipe and a template have one type, chosen when saved
- **Decision:** every recipe and template has one **type**: Main, Side, Snack or Ingredient. Both editors require it on a save. A pasted recipe starts with none, as does one saved before types; it gets one the next time it is saved in an editor, and until then the list shows "No type" and only "All types" holds it. The recipe made for one meal from a template has none, as it isn't listed. The list filters by type beside "Cookable now", and each filter's counts are of what the other one shows. A type replaces the main/side tag; the meal slot tag stays.
- **Alternatives:** (1) keep a main/side tag beside the type. (2) Ask for the type on the paste screen. (3) Give pasted and stored recipes Main until changed. (4) Leave the type optional.
- **Why:** the designs draw one type, with a column and a filter on the list. A main/side tag would say part of the same thing a second time and could contradict it. The paste screen is drawn without a type, and pasting is meant to be quick. A guessed Main would be wrong for sauces and snacks with nothing to show which were guessed; "No type" shows what is left to say.
- **Given up:** recipes without a type are missing from every type's filter until opened and saved, and saving an old recipe now asks for one more thing. A dish can't be both a side and a snack.
- **Affects:** E1, E8, E9a, E12, `recipes_recipe`, `recipes_template`, `recipes_tag`.

## 2026-12-28: A template's parts are groups of categories, products and recipes
- **Decision:** a template has parts of one kind, which the screens call **groups**; the code, the API and the tables keep "part". Every part has a name, a minimum, a maximum, instructions and **rows**: any mix of categories, products and recipes, each with its own amount. A category that holds categories folds open to ticks: what is directly inside it, products too, and one level further where that is a category holding categories, which becomes a heading. All are ticked when it is added. A category that holds only products is one row without ticks, which allows any of them. A food put in the category later is unticked. A food moved out of it stays ticked and allowed, and the editor says so until it is unticked. A part saved before takes a row for every food it allowed, with the amount it had; the category it was ticked from is dropped, and a part that had no name of its own shows its first food's until it is saved.
- **Alternatives:** (1) keep the three kinds of part (from a category, one food, several foods). (2) Ticks at every depth. (3) Ticks in every category, brands too. (4) Read the food list in the migration to keep each category and its ticks.
- **Why:** the three kinds made the person choose the shape of a part before knowing what goes in it, and couldn't mix two categories in one. One level of headings covers "Vegetables, but no beans" without a long tree to tick. A list of brands would offer the same rice twice; to allow one brand, add that product. A recipes migration can't read the catalog's tables (modules don't share them), and keeping the same allowed foods changes no bowl.
- **Given up:** an unticked food deeper than the headings can't be left out without adding the others one by one; a stored category part has to be added again to get its fold back.
- **Affects:** E12, F14, `recipes_template_part`, `recipes_template_row`, `recipes_template_choice`. Supersedes [the three kinds of part](#2026-12-24-a-templates-part-stores-its-kind-and-only-several-foods-have-a-name-and-amounts-of-their-own-superseded-by-groups) and [a category's part listing only what is directly inside it](#2026-12-24-a-categorys-part-lists-only-what-is-directly-inside-it-superseded-by-groups).

## 2026-12-29: A part's minimum and maximum can be left out
- **Decision:** neither number has to be given. An empty minimum is 0, stored as 0. A maximum can be left out, stored as none, and a bowl then takes every allowed food in the house. A new part has a minimum of 0 and no maximum. Stored parts keep their numbers.
- **Alternatives:** both required, a new part at 1 and 1; a large number standing for no limit.
- **Why:** "whatever vegetables we have" needs no numbers, and a large number would be a limit to keep raising and would read as one ("up to 99").
- **Given up:** a new part is optional and takes everything until numbers are set, so a part with one thing a bowl must have, such as rice, needs both set.
- **Affects:** E8, E12, F14, `recipes_template_part`.

## 2026-12-28: A part says how many as a minimum and a maximum
- **Decision:** a template's part has a minimum and a maximum number of foods, and no "optional" mark. The minimum is what a bowl must have: "cookable now" asks for it, and only what is short of it goes on the shopping list. From there up to the maximum only what is in the house is added, and the minimum of every part is filled before any part gets more. A minimum of 0 is an optional part. The maximum may be more than the foods the part allows; the minimum may not. A template stored with one number and an "optional" mark keeps its exact meaning: an optional part is 0 to its number, any other its number to its number.
- **Alternatives:** one number and an "Optional" tick; refusing a maximum above the allowed foods; lowering every stored minimum to 1.
- **Why:** "one vegetable at least, three if we have them" can't be said with one number and a tick, which only offers all or nothing. A maximum is a wish, not a need: unticking a food shouldn't stop a template saving, so the bowl takes what there is and the editor says how many are allowed now. A minimum is a need, so it has to be one that can be met. Lowering stored minimums would change what counts as cookable without anyone asking.
- **Given up:** two numbers to set where most parts want one; a maximum can say 3 where no bowl will ever hold 3.
- **Affects:** E8, E12, F14, `recipes_template_part`. In the decisions about templates below, "optional" is a minimum of 0 and "how many" is the minimum.

## 2026-12-28: A new dish gets the "Leftovers" shelf life
- **Decision:** each new dish, a template meal's too, starts with a [shelf life](stock.md#2026-12-28-a-product-picks-one-named-shelf-life) named "Leftovers", which the app makes the first time as "use by" with no days. It is an ordinary shelf life otherwise, and a dish can be given another. The app puts dishes in no category.
- **Alternatives:** a "Leftovers" category that gives every dish its dates; asking for the date at every cook.
- **Why:** leftovers' dates are still set once, for every dish, and are use by because old leftovers are a matter of safety. A homemade sauce that is also in "Pasta sauce" can't get a jar's shelf life, since categories have none. The category existed only for the dates.
- **Given up:** the stock view doesn't gather leftovers in one row unless the household puts its dishes in a category. The first leftovers ask for their date until the household fills in the days.
- **Affects:** C2, D12, E5a, F14; `stock_household_settings`. Supersedes "Every dish is in the "Leftovers" category".

## 2026-12-27: Every dish is in the "Leftovers" category (superseded by [the Leftovers shelf life](#2026-12-28-a-new-dish-gets-the-leftovers-shelf-life))
- **Decision:** the catalog puts each new dish, a template meal's too, in one "Leftovers" category, which starts as "use by" with no shelf life. It is an ordinary category otherwise: its dates are changed on its form, and a dish can be in others too.
- **Alternatives:** copy the dates of the template's last bowl; set them on every dish.
- **Why:** leftovers' dates are set once, for every dish, so nothing is copied from an earlier dish and no new one has to be set by hand. It is use by because old leftovers are a matter of safety.
- **Given up:** every dish shares these dates, and a category it is also in can only make them stricter, unless that one is inside Leftovers ([the strictest wins](stock.md#2026-12-27-where-categories-disagree-the-strictest-wins-superseded-by-one-named-shelf-life-per-product)). The first leftovers ask for their date until the household fills in a shelf life.
- **Affects:** C1, C2, D12, E5a, F14; `catalog_household_settings`. Supersedes "A bowl's dish takes its dates from the last bowl of its template".

## 2026-12-27: A part of one food is shaded as a heading
- **Decision:** on a template's page, the one row of a part of one food is shaded and starts where the headings do, with "optional" beside the name, and the foods of the other parts are indented under their headings. The row is still there when there is none of the food.
- **Alternatives:** a row like the other foods, with "optional" under its name; the design's "None in stock" in place of the amounts when there is none.
- **Why:** each part starts with one shaded line, so where a part begins and which foods are under it show at a glance. "60 g / 0 g" says more than "None in stock".
- **Given up:** a food's name sits in two places down the column, depending on its part.
- **Affects:** E12; supersedes where the row and "optional" go in [a part of one food is one row](#2026-12-26-a-part-of-one-food-is-one-row-how-it-looks-superseded-by-shaded-as-a-heading).

## 2026-12-26: A part of one food is one row (how it looks superseded by [shaded as a heading](#2026-12-27-a-part-of-one-food-is-shaded-as-a-heading))
- **Decision:** on a template's page, a part of one food is that food's row under Ingredients, with no heading. "Optional" goes under its name, and the row is there when there is none of the food ("100 g / 0 g"), red only when the part is required.
- **Alternatives:** a heading over the one food, as for other parts; the same merging for any part that happens to allow or have in stock a single food.
- **Why:** the heading repeats the food's name and there is nothing to choose. A part from a category or of several foods keeps its heading, as its name and count say something the row doesn't.
- **Given up:** an optional food there is none of no longer reads "None in stock".
- **Affects:** E12.

## 2026-12-26: Stock that can't be counted is an error on the recipe's page
- **Decision:** when a product in stock is left out of a food's total for being measured the other way (ml in a category of g), the recipe's page says so in an error that names the food and the products. The amounts are unchanged.
- **Alternatives:** say nothing; count it at the assumed 1 g/ml (B8a).
- **Why:** "none in stock" beside a full bottle reads as a wrong stock count and hides what to fix. Stock totals don't convert on an assumption ([B](../features/b-foods/erd.md)).
- **Given up:** the error says what is wrong, not how to fix it, and a food's measure can't yet be changed on screen.
- **Affects:** B8a, E8.

## 2026-12-26: A pasted line is read as far as it says, and no further
- **Decision:** g, kg, ml and l are filled in when they match the food's measure, which is reading, not converting. Foods are found by name only and no choice is remembered. "To taste" is a note on a line that still needs an amount. A line ending in a colon with no number is a heading and is left out. Blank lines separate steps, or each line does when there are none. An ingredient no step names goes in the first ([as for imports](#2026-12-23-ingredients-belong-to-the-step-they-go-in-at)).
- **Alternatives:** leave every amount empty; remember which food a line meant; allow an ingredient without an amount (E1c) for "to taste"; make headings ingredients; blank lines only.
- **Why:** an amount the text states needs no typing, and what it doesn't state is never guessed. Most sites give steps with single line breaks, which blank lines alone would make into one step. Remembering choices and E1c are features of their own, and the pasted text and chosen food are kept, so remembering needs nothing new stored.
- **Given up:** a food called something else ("baking soda" for bicarbonate of soda) is matched by hand in every recipe. "Salt, to taste" has to be given an amount or removed. A step wrapped over several lines, with no blank line anywhere, is split.
- **Affects:** E1c, E9a.

## 2026-12-26: Pasting converts nothing at first
- **Decision:** the first version of pasting (E9a, **M**) suggests no weights and leaves °F and inches as written. A person types the grams or ml in the recipe editor. Until then the recipe is planned as one without ingredients: no finished weight, no stock check, no nutrition. Converting for the user is its own requirement (E9b, **L**).
- **Alternatives:** build suggested weights, the Convert screen and Auto-convert with it.
- **Why:** what saves time first is getting a recipe's name, steps, ingredients and foods in without typing them, in under a minute, and none of that needs converting. Suggestions need densities and unit weights that foods don't have yet, and at the assumed 1 g/ml a cup of flour comes to about twice its weight. The pasted text is kept, so converting can be added to recipes already imported.
- **Given up:** every cup, spoon, ounce and piece is weighed or worked out by the person. Until then a planned recipe says nothing about stock or nutrition, and the steps may show °F and inches.
- **Affects:** B7, B8, E3, E6, E8, E9a, E9b, J5, `recipes_recipe`, `recipes_ingredient`; supersedes the suggested weights, and planning from them, in [pasting comes before web import](#2026-12-24-pasting-a-recipe-comes-before-web-import-and-a-pasted-recipe-is-incomplete-until-converted-suggested-weights-put-off-by-converting-nothing-at-first).

## 2026-12-25: A template has a page to read
- **Decision:** a template's name in the recipe list opens a page that shows its parts with what is in the house for each, and its steps, at a multiplier that starts at 1x (one person's bowl) and can be any number above 0. The editor is behind its Edit button.
- **Alternatives:** the name opens the editor, with no page to read; a number of people in place of the multiplier.
- **Why:** what a bowl can be made of today, and how, can be seen without planning a meal or opening a form. A multiplier also gives half a bowl, or one and a half.
- **Given up:** changing a template takes one more tap. The multiplier isn't carried to the plan, where a meal is one bowl for each person who eats.
- **Affects:** E12, `/recipes/templates/<id>`; supersedes the "no page to read one" part of [how a template is opened](#2026-12-24-how-a-template-is-opened-filled-in-and-deleted-no-page-to-read-one-superseded-by-a-page-to-read).

## 2026-12-25: What a template's page says about the house
- **Decision:** where the design differed or left a gap:
  - A part lists the foods in stock, and also those that count without being in stock: one that is never stocked, and a dish that can be made. Other foods aren't listed. A part of several foods with none of them says "None in stock" in its step.
  - Foods are in the order planning a meal uses: in date, frozen, past their date, then those there isn't enough of; soonest date first within each. Expired food is last and never counts.
  - A date within 7 days reads "Date 26 Dec".
  - A required part that falls short is marked in its heading, with no sentence on what to do about it until the shopping list is built.
  - Nothing on the page says what 1x is.
  - What is typed as the multiplier and isn't a number is explained under the box, and the last good number comes back on leaving it.
  - A template no meal was cooked from yet reads "Never cooked."
- **Chosen by the builder, to confirm:** overdue food says so and still counts, as in a recipe (E8). Without the stock module every food is listed, with nothing about stock.
- **Alternatives:** as designed: only foods in stock, by date alone, "use by" within 5 days for every food, "Never used.", and a sentence that Gramstock picks a food to buy. A line under the multiplier saying that 1x is one person's bowl.
- **Why:** the page agrees with "cookable now" on what counts and with the plan on what comes first. A date may be a best before, and 7 days is what the stock screen reads. Nothing is put on a shopping list yet, and only cooking is recorded, not use.
- **Given up:** a reader has to know what 1x means, the page doesn't name allowed foods that aren't in the house (the editor does), and a planned meal that isn't cooked yet leaves "Never cooked."
- **Affects:** C1, D7a, E8, E12.

## 2026-12-24: A bowl's dish takes its dates from the last bowl of its template (superseded by [the leftovers category](#2026-12-27-every-dish-is-in-the-leftovers-category-superseded-by-the-leftovers-shelf-life))
- **Decision:** the dish made for a meal from a template starts with the date type and shelf lives of the newest dish made from the same template that has a date type, if there is one. On the plan the meal is called what the template is; its dish carries the date too ("Korean rice bowl, 26 December").
- **Alternatives:** set them on every bowl's dish, as on a new recipe's; keep them on the template.
- **Why:** leftovers can't be saved without a date type, and every bowl is a new dish, so the household would be asked each time. A template has no food to hold them.
- **Given up:** the first bowl still has to be set by hand, and a bowl of quite different foods starts with the last one's dates.
- **Affects:** C1, C2, D12, F14.

## 2026-12-24: A part's foods come from different products
- **Decision:** when a template's part asks for two foods, each must be covered by products the other doesn't use. With "Spinach" and "Leafy greens" both ticked and only spinach in the house, one place is filled, not two; with kale there too, both are. When two parts compete for one food, other combinations are tried before a part is called missing, and if one still falls short it is the later one in the template. If the combinations are too many to work out, the list says nothing about that template.
- **Alternatives:** count every ticked food with enough in stock, so spinach fills both places. Fill the parts one after another, first come first served. Guess when there are too many combinations.
- **Why:** "two vegetables" means two different ones. Filling in order would call a bowl missing that can be made. A guess could be wrong without anyone seeing it.
- **Given up:** a slower and more complex calculation, and a very large template may show "–".
- **Affects:** E8, E12.

## 2026-12-24: A template is cookable now when every part can be filled
- **Decision:** a template counts as "cookable now" when each part that isn't optional has enough different allowed foods in stock, each covering one person's grams. The same grams never serve two parts, and expired packages don't count. A recipe allowed in a part counts through its ingredients. A template that falls short names its parts ("Missing 1: Protein").
- **Alternatives:** name the missing foods, as for a recipe.
- **Why:** these are a recipe's rules (E5, E8), applied to parts. Any of a part's foods would fill it, so no single food is missing.
- **Given up:** the list doesn't say what to buy, and "cookable" promises a bowl for one person, not for the whole household.
- **Affects:** E5, E8, E12.

## 2026-12-24: A template meal's dish stays out of the food list
- **Decision:** the recipe made for a meal from a template has a dish like any other, but that dish is left out of the food list and the pickers, and its name carries its date.
- **Alternatives:** list it like any dish; make no dish for such a meal.
- **Why:** leftovers need a dish to go into stock as (D12). Listed, every bowl planned would add another "Korean rice bowl".
- **Given up:** a bowl's leftovers can't be picked as an ingredient of a recipe, and these dishes need handling of their own wherever foods are listed.
- **Affects:** B1, B15, D12, E12, F14, `catalog_product.listed`; an exception to [each recipe owning a product in the food list](#2026-12-19-each-recipe-owns-a-product-in-the-food-list).

## 2026-12-24: A category's part lists only what is directly inside it (superseded by [groups](#2026-12-28-a-templates-parts-are-groups-of-categories-products-and-recipes))
- **Decision:** a part from a category offers the categories and products directly inside it, to tick. Anything deeper, and any recipe or food from elsewhere, is added with "Add a product or recipe", and shown as a row of its own marked Recipe, Product or Category. The design shows only an added recipe.
- **Alternatives:** list every food at any depth.
- **Why:** "Basmati rice" is one choice that takes in its own products, so listing each brand beside it would offer the same rice twice and make a long list to tick.
- **Given up:** picking one brand takes a search.
- **Affects:** E12.

## 2026-12-24: How a template is opened, filled in and deleted ("no page to read one" superseded by [a page to read](#2026-12-25-a-template-has-a-page-to-read))
- **Decision:** a template's name in the recipe list opens its editor; there is no page to read one. A new part from a category or of one food shows a search box until a food is chosen, and the choice is then fixed: to change it, the part is removed. A part of several foods has a "Name" box at the top. Foods can't be made from this editor. Deleting is a button in the editor with one confirmation, as for a recipe. The designs show only finished parts.
- **Alternatives:** (1) a page to read a template. (2) Changing a part's category in place. (3) Making a category from the editor, as the recipe editor does (B16).
- **Why:** there is nothing to do with a template but change it, since meals are planned from the plan. A changed category would leave none of the ticks meaning anything. A category made here would be empty, with nothing to tick.
- **Given up:** a food that is missing has to be added under Foods first, leaving the editor.
- **Affects:** B16, E12.

## 2026-12-24: The template editor names the unit of what it offers
- **Decision:** each row's box shows its own unit, g or ml (g or ml for a category holding both). The column is headed "Grams each" when every row of the part is in g, and "Amount each" otherwise. The hint says amounts are where one person's bowl starts, and that for people with nutrition on they are adjusted to their targets.
- **Alternatives:** always "Amount each".
- **Why:** amounts are in each food's own unit ([decision](#2026-12-24-a-templates-amounts-are-in-each-foods-own-unit)) and most parts are all grams. Portions are worked out from targets for those with nutrition on (F3).
- **Given up:** the label can change as foods are ticked.
- **Affects:** E12.

## 2026-12-24: A template's part stores its kind, and only several foods have a name and amounts of their own (superseded by [groups](#2026-12-28-a-templates-parts-are-groups-of-categories-products-and-recipes))
- **Decision:** a part stores whether it is from a category, one food or several foods, and the category it was ticked from. A part from a category or of one food has one amount for the part and takes its name from that category or food. A part of several foods has a name of its own and an amount on each food, none on the part. Any kind of part may allow a recipe.
- **Alternatives:** (1) store only the allowed foods. (2) Let any food in any part have its own amount. (3) A stored, editable name on every part. (4) Recipes in category parts only, the one place the design shows one.
- **Why:** without the kind and the category, a saved part reopens as a plain list and its unticked foods are gone. The rest follows the design: one amount is enough for foods that stand in for each other, while garnishes differ too much to share one. A name that is read from the food can't go stale. A recipe's dish is a food like any other, so a rule against it would be extra.
- **Given up:** one food in a category part can't have its own amount, and "Rice" can't be called "Base".
- **Affects:** E12, `recipes_template_part`, `recipes_template_choice`.

## 2026-12-24: A template's amounts are in each food's own unit
- **Decision:** an amount in a template is a number in the unit of the food it is used for: "30 each" is 30 g of gochujang or 30 ml of soy sauce, whichever is picked. The design shows grams for every food.
- **Alternatives:** (1) grams for every food, converted by density when a meal is planned. (2) A part's amount in its category's unit, with an amount of its own for each food measured the other way. (3) Refuse a part that mixes g and ml.
- **Why:** a food is typed in its own unit everywhere else ([decision](#2026-12-24-an-ingredient-is-typed-in-its-foods-own-unit-for-now)), and nothing has to be converted with a guessed density.
- **Given up:** in a mixed part the amounts aren't the same weight, and a screen has to say "g or ml" there.
- **Affects:** E12, F14, `recipes_template_part`, `recipes_template_choice`.

## 2026-12-24: A food added to a category later is unticked in templates
- **Decision:** when a food is put in the category a template's part is ticked from, it appears there unticked. A category that is itself ticked ("Basmati rice") takes in its new products.
- **Alternatives:** tick it automatically, and store which foods were unticked.
- **Why:** a template should never use a food nobody chose for it.
- **Given up:** a new kind of rice has to be ticked in each template that should use it.
- **Affects:** E12, F14, `recipes_template_choice`.

## 2026-12-24: A recipe warns when cooking it would use food past its date (when to warn superseded by [a last resort](stock.md#2026-12-24-food-past-its-date-is-a-last-resort-and-the-person-is-asked-before-cooking))
- **Decision:** the warning (E8a) shows when this batch would take from a package past its date, on the recipe's page, in cook mode and in the cook confirmation. An expired package doesn't count as in stock for "cookable now"; an overdue one does.
- **Alternatives:** warn about any old package of the food; count expired packages too; also warn in the recipe list.
- **Why:** the warning matters when the food is about to be used, and one about a package that stays on the shelf would be noise. The app says to bin expired food, so it can't also call a recipe cookable with it; overdue food is usually still fine.
- **Given up:** an old package this batch doesn't reach goes unmentioned here; the stock view still shows it.
- **Affects:** C1, D7, E8, E8a, E11, F8.

## 2026-12-24: The ingredient panel opens on Stock
- **Decision:** the panel's tabs are Stock, then Food, and it opens on Stock. This follows the design.
- **Alternatives:** Food first.
- **Why:** while reading a recipe, "do I have this?" comes up more often than "is this food set up right?", and it matches the panel on the stock screen.
- **Given up:** changing the food takes one more tap.
- **Affects:** E1.

## 2026-12-24: Pasting a recipe comes before web import, and a pasted recipe is incomplete until converted (suggested weights put off by [converting nothing at first](#2026-12-26-pasting-converts-nothing-at-first))
- **Decision:** import starts with pasted text (E9a); web pages (E9) come later. Imperial units are accepted only there. Until its amounts are in g or ml the recipe is incomplete: it can be planned from suggested weights, but not cooked, and converting has to give every ingredient a food and a weight. The pasted text is kept, whole and per line.
- **Alternatives:** start with web pages; cups and ounces as measures; cook with weights missing and take nothing from stock for those lines; bar planning too; keep only the whole text, or nothing.
- **Why:** pasting is easier to build than reading web pages. Metric only stays true, since nothing is calculated in imperial units. Weighing while measuring out for the first cook is when the real weights are at hand. The kept line lets a doubtful weight be checked.
- **Given up:** a recipe on a web page is copied by hand, in two parts. A pasted recipe can't be cooked in a hurry without converting it. Plans made before then rest on suggestions, which 1 g/ml can put well off for flour or syrup.
- **Affects:** B7, B8, B8a, E9, E9a, E11, J5, `recipes_recipe`, `recipes_step`, `recipes_ingredient`.

## 2026-12-24: Portions on a "no cooking" recipe are only a multiplier (superseded by [a multiplier on every recipe](#2026-12-29-a-recipe-is-scaled-by-a-multiplier))
- **Decision:** a recipe with no cooking may be scaled 1x to 6x, which multiplies its amounts. Nothing is stored, calculated or eaten in portions.
- **Alternatives:** as designed: a number of portions on the recipe, with nutrition per portion and portions counted when it is made and eaten.
- **Why:** it keeps "no servings" (below) without exceptions, while making three sandwiches stays one tap.
- **Given up:** the sandwich someone ate is typed in grams.
- **Affects:** E1, E3, E4, E7, F8.

## 2026-12-24: Optional ingredients count in nutrition and in the estimated weight
- **Decision:** a recipe's nutrition and the sum of its ingredients include the optional ones.
- **Alternatives:** leave them out; show a range from without to with them.
- **Why:** cooking takes them out of stock by default, so the numbers describe the same dish.
- **Given up:** a dish made without one is counted slightly too high.
- **Affects:** E3, E4.

## 2026-12-24: A template's part may allow a whole category
- **Decision:** the foods a part may use can be categories as well as products and recipes' dishes. This follows the design.
- **Alternatives:** products and dishes only.
- **Why:** "Basmati rice" should cover whichever brand is in the house, and a new brand shouldn't mean editing the template.
- **Given up:** a part can pick a product its author never thought of.
- **Affects:** E12, F14, `recipes_template_choice`.


## 2026-12-24: Cook mode's ticks stay in the browser tab
- **Decision:** what is ticked in cook mode is kept by the browser tab, for one recipe and batch size. It survives a reload, and is cleared by "Stop cooking" and by saving the cook. Ticking every ingredient one by one brings the steps as "Got everything" does. Chosen while building; not yet confirmed by the product owner.
- **Alternatives:** save the ticks in the host, so another device carries on; keep them only while the page is open.
- **Why:** the plan was for ticks that a reload doesn't lose, and saving them in the host would add a table, routes and events for something worth nothing once dinner is made.
- **Given up:** cooking can't be moved from the laptop to the phone, and closing the tab loses the ticks.
- **Affects:** E11.

## 2026-12-24: A cook can save the finished weight with a tick
- **Decision:** the cook confirmation asks how much was made, filled in from the recipe. While the recipe's finished weight is still estimated, a tick under the box, "Save as the recipe's finished weight", saves it. The tick is off until ticked, and isn't offered for a scaled batch (chosen while building, not yet confirmed).
- **Alternatives:** save the typed amount as the weight on the first cook without asking; only the editor sets it.
- **Why:** the pan is being weighed at that moment, and nothing is saved on the recipe unasked. A scaled batch's weight is not the weight of what the recipe's amounts make.
- **Given up:** someone who misses the tick types the weight again in the editor. A first cook of a scaled batch can't set it.
- **Affects:** E2, E3, F8.

## 2026-12-24: What the cook confirmation asks before the planner exists
- **Decision:** "How much was made" starts at the batch being made and can be changed; it decides the leftovers and never changes what is taken from stock. "Eaten now" starts empty and has to be filled in, 0 included. Leftovers are one package, with a freezer tick and a date filled in from the dish's shelf life. Chosen while building; not yet confirmed by the product owner.
- **Alternatives:** no amount to change, as F8 first had it; "Eaten now" starting at 0 or at the whole batch.
- **Why:** either starting value would be a guess that changes stock if nobody looks at it: at 0 the whole batch appears in stock, at the whole batch nothing does.
- **Given up:** one more box to fill in on every cook.
- **Affects:** D12, E2, F8.

## 2026-12-24: A cook takes from stock before it is recorded
- **Decision:** the cook workflow applies the deductions first and records the cook only once they succeed. If stock refuses (a package changed since the dry run), nothing has been written and the screen plans again.
- **Alternatives:** record the cook first, and have stock take what it can of a changed package and record the rest as a shortfall.
- **Why:** what the person confirmed is what gets taken, or nothing. A workflow is only retried forward once a step has written something, so the one step that can refuse has to be first.
- **Given up:** someone using a package while a cook is being confirmed means confirming it again.
- **Affects:** E5, F8; [ERD](../erd.md#12-running-across-processes-events-request-context-workflows) section 12.

## 2026-12-24: Optional ingredients are deducted, and a missing one is no shortfall
- **Decision:** cooking takes optional ingredients out of stock like the others, and the person can set one to 0 in the confirmation. One that isn't in stock records no shortfall.
- **Alternatives:** leave them out unless the person adds them; record a shortfall as for any ingredient.
- **Why:** an optional ingredient usually goes in when it is there, and leaving it out of the dish isn't a sign that stock is wrong.
- **Given up:** someone who skips one has to set it to 0, and one used without being in stock goes unnoticed.
- **Affects:** D11, E8, F8.

## 2026-12-24: An ingredient opens its food and stock beside the recipe
- **Decision:** on a recipe's page, choosing an ingredient opens a side panel (a modal on a phone) on its product or category, with two tabs: **Food**, the food's own form, changed and saved there, and **Stock**, the stock view's details of it with their actions. Both are built from the screens that exist, not copies of them.
- **Alternatives:** the form alone or the stock details alone; a short read-only summary with links.
- **Why:** both questions come up at a recipe (is this food set up right, and what is there of it), and each is answered by a screen people already know. The recipe stays as it was, "Make about" included.
- **Given up:** the food form is tall and built for a page, so it scrolls in the panel. A package can't be added from the Stock tab.
- **Affects:** B17, D13, E1.

## 2026-12-24: A food that is never stocked reads "not stocked"
- **Decision:** on a recipe's page, the In stock cell of a food marked never kept in stock (B9a) reads "not stocked", with a tick.
- **Alternatives:** "always there"; an empty cell.
- **Why:** it says why there is no amount, in the words of the food's own setting.
- **Given up:** the words don't say outright that the food is there for this recipe; the tick does.
- **Affects:** B9a, E8.

## 2026-12-24: A short sub-recipe says whether the rest can be made
- **Decision:** on a recipe's page, a sub-recipe's dish there isn't enough of reads "150 g / 50 g", the amount needed beside what is in stock, and under its name "the rest can be made", not marked and not counted as missing, or "to make the rest, missing: Carrots", with the amounts in red.
- **Alternatives:** the amounts only, with missing foods named in the recipe list alone; a warning whenever the dish itself is short.
- **Why:** what is missing inside a sub-recipe isn't among the page's own ingredients, so the line is the only place to name it. A warning on a dish that can be made would disagree with "cookable now".
- **Given up:** a line can take three rows, and no design shows it.
- **Affects:** E5, E8.

## 2026-12-24: A new step starts with an empty ingredient line
- **Decision:** every new step in the recipe editor, a new recipe's first one too, has one empty ingredient line. "Add a step" puts the focus in its food box; a new recipe starts in the name box. The keyboard then goes from a new step straight to its first ingredient. A line with nothing entered on it (no food, amount, note or "optional") is left out on save, without a complaint.
- **Alternatives:** a new step with no line, and the focus on "Add an ingredient" (two presses of Enter to reach the food box); refusing to save until the empty line is filled or removed.
- **Why:** most steps add something. A step may also add nothing (E1), and its empty line shouldn't have to be removed by hand.
- **Given up:** a step without ingredients shows an empty line in the editor until the recipe is saved.
- **Affects:** E1.

## 2026-12-24: An ingredient's food is typed before its amount
- **Decision:** on each ingredient line of the recipe editor, the food box comes first, then the amount and its unit. On a phone the food has its own line, with the amount below it.
- **Alternatives:** the amount first, as the editor's designs have it and as a written recipe reads.
- **Why:** it is more natural to name the item and then say how much: it is the order a person thinks in while writing a recipe down, and the unit is the food's own, so it is known once the food is chosen.
- **Given up:** the editor reads in the other order from the recipe page's steps ("200 g Onions") and differs from its design.
- **Affects:** E1; the editor's designs.

## 2026-12-24: What a recipe needs to be saved, and deleting one in use
- **Decision:**
  - Every step needs text, even one that holds ingredients.
  - A recipe may have no ingredients. It then has no finished weight, and can't be scaled, until it is weighed.
  - A recipe with a deleted food as an ingredient can't be saved until that ingredient is replaced. The editor shows the error on its line.
  - A recipe that others use can be deleted; the one confirmation names the recipes that use it.
  - Limits: 4,000 characters of step text, 200 of an ingredient's note, 200 steps, 500 ingredients.
- **Alternatives:** accept a step with only ingredients; require an ingredient; let a line keep its deleted food with a warning; refuse to delete a recipe in use, or delete it without naming the others.
- **Why:** a step says what to do, also in cook mode. A half-written recipe can be saved and finished later. A deleted food is an error to fix, not to hide ("strict, and loud about errors"). Naming the recipes affected lets a person delete knowingly without editing the others first.
- **Given up:** a quick recipe needs words in each step. Fixing a typo can first require replacing a deleted ingredient, and deleting a recipe can leave others in that state.
- **Affects:** E1, E3, E5, E7.

## 2026-12-24: "No cooking" is a tick under the finished weight
- **Decision:** the recipe editor has a "No cooking" tick under Finished weight, which disables the weight box. Such a recipe's weight, the sum of its ingredients, isn't marked "estimated".
- **Alternatives:** leave the control out of the first editor; wait for a design; mark the weight "estimated" as for any unweighed recipe.
- **Why:** the tick decides whether the weight box applies, so it sits with it. With nothing to weigh, an "estimated" mark could never be removed.
- **Given up:** one more control that no design shows; a later design may move it.
- **Affects:** E2, E3.

## 2026-12-24: An ingredient is typed in its food's own unit for now
- **Decision:** the first recipe editor offers one unit per ingredient: g for a food measured in grams, ml for one measured in millilitres. Teaspoons, tablespoons, and ml of a food in grams (or the reverse) come later. Narrows the "Named portions" point of [the entry below](#2026-12-24-what-the-first-recipes-build-leaves-out), which still had spoons.
- **Alternatives:** offer g, ml, tsp and tbsp for every food, as the editor's design does, and store the amount and unit as typed; keep only spoons as typed, so "200 ml" of a food in grams comes back as "200 g".
- **Why:** foods have no density yet (B8), so any conversion would assume 1 g/ml (B8a), and cooking would take the wrong amount out of stock. With one unit per food nothing is converted.
- **Given up:** a recipe written in spoons has to be weighed or converted by the person typing it. When more units are offered, the recipe must also store what was typed, in any unit and not only spoons.
- **Affects:** B7a, B8, B8a, E1; [E's ERD](../features/e-recipes-and-nutrition/erd.md) (`recipes_ingredient`).

## 2026-12-24: Recipe loops are looked for when a recipe is read
- **Decision:** a loop made by a later category change isn't stored on the recipe. The recipes module looks for loops each time it reads, scales or cooks a recipe, and names the loop it finds. What a loop does to a recipe is as in the 2026-12-19 entry on recipe loops, whose stored mark this replaces.
- **Alternatives:** a stored mark, set when the catalog's `catalog.membership.changed` event arrives.
- **Why:** computed values aren't stored (ERD rule 6.9). The check is always right and the error goes as soon as the category is fixed, while a mark can be out of date and needs modules to receive each other's events, which isn't built.
- **Given up:** a little work on every read, small for a household's recipes.
- **Affects:** E5; [E's ERD](../features/e-recipes-and-nutrition/erd.md) (`recipes_recipe`).

## 2026-12-24: What the first recipes build leaves out
- **Decision:** the first build of recipes leaves out parts that lean on something not built yet. All stay requirements:
  - **Nutrition** (E1a, E4, E6): no nutrient values on any recipe screen.
  - **"Who ate":** the cook confirmation has one **Eaten now** amount for the whole household instead of a list of people. Made minus eaten becomes leftovers (D12). The list comes with sign-in and the planner; [a planned meal has it](nutrition-and-planning.md), and cooking from a recipe's page keeps the one amount.
  - **Templates** (E12): with the planner, the only thing that uses them.
  - **Named portions** (B7): an ingredient is typed in g, ml, tsp or tbsp (narrowed by [the food's own unit](#2026-12-24-an-ingredient-is-typed-in-its-foods-own-unit-for-now)).
  - **"To taste" ingredients** (E1c), and **tags, times and images** (E1). Ingredient notes and optional ingredients are in.
- **Alternatives:** wait for the planner and sign-in; put all leftovers in stock without asking what was eaten; one unnamed portion weight per food, as the editor's design draws it; build the template editor before anything can use it.
- **Why:** cooking from stock is useful without people or a plan, and each part left out can be added without changing what is stored for the rest.
- **Given up:** "2 onions" has to be typed in grams, and salt to taste needs an amount or stays in the step's text. Nothing records who ate a dish cooked before the planner exists.
- **Affects:** B7, D12, E1, E1a, E1c, E4, E6, E12, F8.

## 2026-12-24: The finished weight is not required
- **Decision:** a recipe can be saved without a finished weight. The sum of the ingredients is then used, marked "estimated" (E3).
- **Alternatives:** require it.
- **Why:** a dish that hasn't been cooked can't be weighed, so requiring a number would make people invent one.
- **Given up:** a saved recipe's portions and nutrition may rest on an estimated weight.
- **Affects:** E2, E3.

## 2026-12-24: Cookable now looks inside sub-recipes
- **Decision:** when there isn't enough of a sub-recipe's dish in stock, "cookable now" checks the ingredients for the rest of it, level by level. Only the foods that are really missing are listed.
- **Alternatives:** count the sub-recipe itself as missing until some has been made.
- **Why:** it matches what cooking does (E5): leftovers first, then the sub-recipe's own ingredients.
- **Given up:** "cookable now" doesn't say that a sub-recipe has to be made first, which can add a lot of time.
- **Affects:** E5, E8.

## 2026-12-24: A dish's categories and shelf life are set on its food form
- **Decision:** a recipe's output is a product in the food list, and its date type, shelf lives and categories are set there, on the food form, with a link from the recipe.
- **Alternatives:** a section in the recipe editor; asking for the leftovers' date at every cook without saving a shelf life.
- **Why:** the form already does this for every product, so there is one place for the job and nothing new to design.
- **Given up:** a recipe is set up on two screens, against "nothing behind a hidden step". The first time leftovers are saved, the dish may still need its date type.
- **Affects:** C1, C2, D12, E5a.

## 2026-12-24: A dish is renamed and deleted only from its recipe
- **Decision:** the catalog refuses to rename, delete or change the measure of a recipe's product (`prepared`) through its ordinary operations, and has separate ones for the recipes module. The food form shows the dish's name as text with a link to the recipe; its categories and shelf life stay editable there.
- **Alternatives:** let the food form change it and have the recipe follow, or show an error on the recipe afterwards.
- **Why:** a recipe always has exactly one product with its name. Changing one without the other breaks that, and the catalog doesn't know about recipes, so it can only refuse.
- **Given up:** a few more operations in the catalog's contract, and one more step for someone who starts on the food form.
- **Affects:** B17, B18, E1, E5a; `catalog_product.prepared`.

## 2026-12-24: Undoing a cook and deleting a recipe get simple controls without a design
- **Decision:** the recipe's page offers Undo beside its last cook while undo is possible (F8a). The recipe editor has a Delete button with one confirmation, like the food form's (B18).
- **Alternatives:** wait for designs; leave undo out.
- **Why:** without undo, a mistaken "Cooked" leaves stock wrong with no way to fix it.
- **Given up:** two controls no design shows; a later design may move them.
- **Affects:** E1, F8a.

## 2026-12-23: Template recipes build a meal from what is in the house (one person's swap superseded by [separate meals](nutrition-and-planning.md#2026-12-24-people-who-eat-different-bowls-have-separate-meals))
- **Decision:** besides recipes, a household can keep templates: a meal described by parts (a rice, a protein, two vegetables), each with the foods it may use, how many, and starting grams. Planning a meal from a template fills the parts from stock on that day, lets anyone swap foods for everyone or for one person, and turns the result into a recipe for that meal (E12, F14). Drawn in the [designs](../../web/docs/README.md#the-designs).
- **Alternatives:** (1) **A recipe with category ingredients** (E1a): "any rice, any protein". (2) **Many near-identical recipes,** one per combination.
- **Why:** a category ingredient keeps the dish the same and leaves the product to stock (D7); a bowl meal changes in kind from day to day (salmon or tofu, spinach or peas), and that choice is made when planning, from what needs using up. Filling the parts soonest date first turns the template into a way to use up stock. Making a recipe for each meal keeps cooking, leftovers and saved nutrition working as for any recipe.
- **Given up:** one more kind of thing to learn beside recipes and categories. Per-person swaps mean one meal can hold different dishes for different people, which the plan's data model doesn't yet store ([open question](../features/e-recipes-and-nutrition/erd.md#open-questions)).
- **Affects:** E12, F3, F14, G2; [E's ERD](../features/e-recipes-and-nutrition/erd.md) (`recipes_template`, `recipes_template_part`, `recipes_template_choice`, `recipes_recipe.from_template_id`).

## 2026-12-26: The recipe's ingredient list names each food once
- **Decision:** where a recipe lists its ingredients together (its page, the gather list in cook mode, the preview of a paste), lines of the same food are added up into one. Each step still shows its own amount.
- **Alternatives:** one entry for each step's line.
- **Why:** the list answers how much of a food the whole recipe needs, to check and to gather. With 5 ml of water in one step and 100 ml in another, that is 105 ml, not two amounts to add up in your head.
- **Given up:** the list no longer shows that a food goes in more than once; the steps do.
- **Affects:** E1, E11.

## 2026-12-23: Ingredients belong to the step they go in at
- **Decision:** each step of a recipe holds the ingredients that go in at that moment; a step may hold none. The recipe still shows all its ingredients together, in step order (E1). Drawn in the [designs](../../web/docs/README.md#the-designs).
- **Alternatives:** one ingredient list for the recipe, with steps as text only.
- **Why:** a cook with wet hands needs to see what goes in now, without matching the step's words against a list. Cook mode walks the steps with each one's ingredients (E11), which needs the link. Nutrition, deductions and shopping read the full list, so nothing else changes.
- **Given up:** typing a recipe takes a little longer, since each ingredient is placed in a step; a recipe imported from a web page (E9) arrives as one list and needs its ingredients placed by hand or put in the first step.
- **Affects:** E1, E9, E11; [E's ERD](../features/e-recipes-and-nutrition/erd.md) (`recipes_ingredient.step_id`).

## 2026-12-19: Ingredients can be "to taste", left out of nutrition
- **Decision:** an ingredient may have no amount if it's explicitly marked "to taste" (or "for frying", "for boiling"). It must be in stock for cookable now, but it's never deducted or put on the shopping list from the plan, and it's left out of nutrition, with the recipe and the day's accuracy notes naming it.
- **Alternatives:** require an amount on every ingredient (the earlier rule); estimate a typical amount; count it as an optional ingredient.
- **Why:** 31 of the author's 403 Tandoor ingredient lines (8%) have no amount, mostly salt, pepper, water and garnish. Requiring a number would make people invent one, which is worse than an honest gap. Making it an explicit mark keeps the strict rule: an amount left blank by mistake is still refused.
- **Given up:** day totals undercount what's "to taste", salt most of all, which matters for the WHO salt limit. The accuracy note says so rather than hiding it.
- **Affects:** E1c, E3, E8, F11, G2.

## 2026-12-19: One output per recipe
- **Decision:** a recipe makes exactly one output product.
- **Alternative:** several weighed outputs (broth and shredded chicken from one stock recipe).
- **Why:** nobody can tell how the ingredients' nutrients split between outputs; the app would have to ask the user or make up values. Adding outputs later only changes the recipes module.
- **Given up:** two-output cooking can't be modelled exactly.
- **Affects:** E1, E5.

## 2026-12-19: A cook can be undone only while its packages are untouched
- **Decision:** undoing a cook is allowed while none of the packages it drew from has been removed and its leftovers are untouched; otherwise the app refuses and says why. Undo writes reverse movements (nothing is deleted) and returns the plan entry to planned. It runs as a repeat-safe workflow.
- **Alternatives:** no undo; always allow undo, recreating removed packages; undo as much as possible and report the rest; allow undo as long as the cook's events are still kept (30 days).
- **Why:** without undo a mistaken "cooked" tap leaves stock wrong with no way to fix it, since manual amount corrections are out of scope. Limiting it to untouched packages keeps undo exact and easy to explain. Undo can't be tied to event retention: events only say *that* something changed, the movement log is the record of *what* changed, and a binned package can't sensibly be brought back.
- **Given up:** undo becomes unavailable as soon as any of the cook's packages is scanned out.
- **Affects:** F8a, D; erd.md section 12.

## 2026-12-19: A batch's nutrition is saved at cooking and deleted when no longer needed
- **Decision:** when a recipe is cooked, nutrition saves that batch's values per 100 g (and food-group grams). Leftovers use them, whatever later happens to the recipe or the stock. At the day-end workflow the rows are deleted once no package from the cook is left and every day that ate from it has been saved. Batches never create new foods: every batch is the recipe's one output product.
- **Alternatives:** calculate leftovers' nutrition live from the current recipe; version recipes and point each cook at its version.
- **Why:** frozen chili made in January shouldn't change because the recipe was edited in February, and a frozen brownie's chocolate range shouldn't move every time different chocolate is bought. It follows the same "the past stays as it was" rule as saved days. Deleting the rows once the leftovers are gone keeps the database from filling with per-batch values.
- **Given up:** fixing a mistake in a recipe doesn't fix leftovers already made. One more small table, with a clean-up rule.
- **Affects:** D12, E4.

## 2026-12-19: Recipe loops through categories are refused, and loud when created later (stored mark superseded by [looked for on every read](#2026-12-24-recipe-loops-are-looked-for-when-a-recipe-is-read))
- **Decision:** a recipe can't be saved if it would use, at any depth, a category containing its own output or the output of a recipe that uses it. If a later category change creates such a loop, every recipe in it is marked broken with the loop named, and can't be calculated, planned or cooked until it's fixed.
- **Alternatives:** silently skip such outputs in ranges and deductions (the earlier proposal); detect loops only while calculating.
- **Why:** it follows "strict, and loud about errors". The catalog can't refuse the category change itself, because it must not know about recipes, so the recipes module catches it and makes it visible.
- **Given up:** some reasonable category setups ("Pasta sauce" holding homemade sauce while the sauce recipe uses "Pasta sauce") must be restructured, and a category edit can break recipes until it's fixed.
- **Affects:** E5.

## 2026-12-19: Each recipe owns a product in the food list
- **Decision:** every recipe has one output product in the catalog (marked "prepared"). Ingredients always point at a food; a sub-recipe is an ingredient whose food is another recipe's output.
- **Alternatives:** an ingredient that points at either a food or a recipe; a separate "recipe output" kind of food.
- **Why:** one kind of reference covers products, categories and sub-recipes. The dish can then sit in categories (E5a), be leftovers in stock (D12) and have a shelf life (C) with no special cases, and the catalog never needs to know about recipes.
- **Given up:** the food list holds a product per recipe that users didn't create by hand, which pickers and data-gap reports must handle. A recipe makes only one output (open question in E).
- **Affects:** B1, D12, E1, E5, E5a, F5.

## 2026-12-19: Finished weights are updated by hand until real use shows a problem
- **Decision:** no automatic handling of finished weights that drift between cooks. The user updates the weight by hand. Revisit after real use.
- **Alternatives:** an opt-in "weigh every cook" switch per recipe; ask for a weight once at each new batch size; average all weighings.
- **Why:** it probably won't be a problem for a consistent cook, and it can be addressed if it turns out to be one.
- **Given up:** if a batch is scaled, or water isn't weighed, nutrition per gram can be off by roughly the weight difference (a 10% heavier batch means about 10% less per gram) until the user re-weighs.
- **Affects:** E2, E7.

## 2026-12-19: The app never asks which product a generic ingredient used (superseded by [what was used decides](#2026-12-29-what-was-used-decides-a-batchs-nutrition))
- **Decision:** for a category ingredient ("Chocolate"), the app never asks which product to use and never prompts the user to make a recipe more specific, in the recipe or when cooking. Stock deductions pick products automatically (opened first, then soonest-dated). Cooking never changes a recipe's nutrition.
- **Alternatives:** ask at cooking time; switch a cooked meal to the exact products deducted; suggest narrowing when a range straddles a target.
- **Why:** the user decides how strictly to write a recipe and how closely to follow it. Asking would be nagging, which goes against "accuracy is the user's choice".
- **Given up:** cooked meals stay a range even though the app knows which product was taken from stock, so history is less exact than it could be.
- **Affects:** D7, E1b, F6a, F8.

## By 2026-12-19: No servings; recipes have a finished weight, weighed once
- **Decision:** recipes have no servings. Each has a finished weight, weighed once and saved; portions are grams per person. Until weighed, the ingredient sum is used and marked "estimated".
- **Alternatives:** servings; weighing the finished dish at every cook.
- **Why:** "serves 4" hides how much people actually eat, and gram output lets one recipe feed another. Weighing once keeps cooking quick.
- **Given up:** dishes whose weight varies a lot between cooks (rice, reductions) are less accurate unless the user re-weighs (open question in E).
- **Affects:** E2, E3, E4, F3.

## 2026-12-26: The paste screen previews the recipe
- **Decision:** under its two boxes, the paste screen shows the recipe it would save, drawn with the same parts as the recipe's page: foods found, amounts filled in, and each step with what goes in it. Nothing in the preview can be opened or changed.
- **Alternatives:** the counts under the boxes only, as the design has it.
- **Why:** a line read or matched wrong, or a step split where it shouldn't be, is seen while the text is still in the box and costs nothing to fix. An imported recipe can only be changed in the editor.
- **Given up:** a longer screen, above all on a phone.
- **Affects:** E9a.
