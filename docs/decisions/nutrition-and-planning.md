# Decisions: Nutrition, targets and the week plan

Nutrient calculations, portions, saved days, targets and the built-in guideline ([F](../features/f-week-planner/prd.md), [I](../features/i-targets-and-guidelines/prd.md)). Part of the [decisions log](README.md). Newest first.

---

## 2027-01-01: A missing value counts as the most it could be
- **Decision:** a food without a value for a nutrient adds a range that is certain to hold the true value, by how much of the food there is, and is named ([E6](../features/e-recipes-and-nutrition/prd.md#e6-each-nutrient-on-its-own)). This applies everywhere: recipes, templates, the week, flags and saved days.
  - **The bound** is 0 to 100 g per 100 g, and 0 to 900 kcal for energy. The food's known values narrow it, with 5 g per 100 g to spare. A food in ml is bounded by its weight: its density, or 1.5 g/ml without one.
  - **The most that is missing is kept apart from the known range,** and the average stays the known part's.
  - **A day's mark** is the usual one if the most that could be missing doesn't change it, otherwise "data missing". **A flag** is "met" or "not met" when both ends agree, otherwise "not checked".
  - **The week counts every day with a meal,** however wide its range gets.
  - **Automatic portions** balance a day on the known part if what could be missing, at the grams that gives, is within the person's "on target" percentage of each target. Otherwise they refuse.
- **Alternatives:** (1) Show the nutrient as unknown on the dish and "at least" in totals. (2) Estimate the missing value. (3) Widen the range itself, average included. (4) Always 0 to 100 g, whatever else is known of the food. (5) Leave a day out of the week when too much is missing.
- **Why:** nobody should have to enter values for every product before seeing a recipe's nutrition, and a pinch of oregano shouldn't hide a dish's protein. Nothing holds more of a nutrient than it weighs, and pure fat has the most energy, 900 kcal per 100 g, so the range is true without guessing. A very wide range is fine: the week's energy bar shows both ends, and someone who wants it narrower fills in the foods named. Leaving wide days out would hide just that. The middle of 0 to 900 kcal means nothing, so it must not reach marks or portions through the average. Most gaps are a label without fibre, where the known values narrow the range a lot: flour with 10 g protein, 70 g carbohydrate and 1 g fat can't hold 100 g of fibre. The margin covers rounding: the European Commission's [guidance](https://www.fsai.ie/getmedia/71c87819-77a7-4bf2-b741-2f11cf019c2d/EU-guidance-tolerances.pdf) (December 2012, table 4) rounds to 1 g from 10 g up and lets 0.5 g be declared as 0, so four known values can be about 2 g short; 5 g leaves room for labels rounded per serving (*unverified*). 1.5 g/ml is above honey, at 1.43 in Food Standards Australia New Zealand's [table](https://www.foodstandards.gov.au/business/labelling/nutrition-panel-calculator/specific-gravities) (seen 2027-01-01 in search results only, so *unverified*). That nothing measured in ml has more than 900 kcal per 100 ml is *unverified*: it rests on fat being lighter than water. Portions are stricter than the week because they act on the figures: balancing around a meal of unknown energy overfills the others.
- **Given up:** one main ingredient without values can make a whole week's range too wide to use until it is filled in. Each value has one more figure to keep, show and test. The range is certain only for what it covers: not ingredients without an amount (E1c), nor the error in an estimated finished weight (E3).
- **Affects:** E4, E6, E12, F3, F6, F6a, F7, F10, F10a, F11, I1; `nutrition_cook_value`, `nutrition_cook_group`, `nutrition_snapshot_value`, `nutrition_snapshot_group`. Supersedes how a missing value is shown and judged in [each nutrient on its own](#2026-12-19-each-nutrient-is-calculated-on-its-own-unknown-is-never-zero-what-a-missing-value-does-is-superseded-by-its-bounds), [the known part of a dish](#2026-12-26-the-known-part-of-a-dish-counts-in-totals-as-at-least-superseded-by-bounds-for-missing-values) and [when a day is on target](#2026-12-26-when-a-day-is-on-target-close-or-off-its-incomplete-days-are-superseded-by-bounds-for-missing-values). Unknown is still never zero.

## 2027-01-01: USDA search covers SR Legacy too, after Foundation Foods
- **Decision:** the local USDA database holds SR Legacy beside Foundation Foods. A search lists the matching Foundation Foods first, then SR Legacy's, each with shorter names first. A food in both sets is listed twice.
- **Alternatives:** Foundation Foods only; one list by length of name; leaving out an SR Legacy food that Foundation Foods also has.
- **Why:** Foundation Foods are 424 foods, and 177 lack carbohydrate. SR Legacy adds 7,793, all with energy, protein and fat and all but 436 with carbohydrate, for a database of under 2 MB (checked 2027-01-01). Foundation Foods are newer, and in one list by length they are pushed out of the 20 shown: "chicken" matches 404 foods, mostly SR Legacy's brands and ready meals. Both copies of a food are kept because SR Legacy's often has the values the other lacks, and a match shows its values before it is picked.
- **Given up:** SR Legacy is final, from April 2018, so its values age. A broad word matches far more foods than are shown, and a second word is needed to narrow them. The list doesn't say which set a food is from. The download is 13.5 MB larger.
- **Affects:** B4, B5b; [sources/usda-fdc](../../sources/usda-fdc/README.md). Supersedes, in [the local database](#2026-12-29-usda-search-uses-a-local-database-of-foundation-foods), that it holds Foundation Foods only.

## 2026-12-31: The nutrition card charts each macro's share of the energy
- **Decision:** a recipe's and a template's nutrition card has a pie chart of how much of the energy comes from carbohydrate, protein and fat ([E4](../features/e-recipes-and-nutrition/prd.md#e4-nutrition-per-100-g-of-finished-dish)).
- **Alternatives:** figures only; shares of the macros' weight.
- **Why:** the make-up of a dish is seen at a glance, without comparing three figures. Weight would mislead, as a gram of fat gives more than twice the energy of a gram of the others.
- **Given up:** room on the card. The slices don't show how sure a range is, and needn't add up to the energy figure, which counts more than the three macros.
- **Affects:** E4, E12.

## 2026-12-30: A recipe's nutrition is also shown for the whole batch
- **Decision:** the nutrition card of a recipe's page has two tabs, per 100 g and whole recipe. The second is per 100 g × the finished weight at the multiplier chosen (E7). It opens on per 100 g.
- **Alternatives:** per 100 g only; both figures side by side; per portion.
- **Why:** per 100 g compares dishes, but doesn't say what a batch holds without a sum, and the page already says what the batch weighs. Side by side doesn't fit ranges in the card's width. Portions aren't counted (E7).
- **Given up:** one more control on the card. A whole batch's figure is only as good as its finished weight, which may be estimated, as the card says.
- **Affects:** E4, E7.

## 2026-12-29: A meal can be logged for the six days before today
- **Decision:** Log a meal takes today or one of the six days before. Stock changes when it is saved, and the meal counts on its own day: a saved day gets it with the values of that moment, and its other meals keep theirs. Leftovers are dated from the meal's day. Correcting a day from the plan still leaves stock alone.
- **Alternatives:** today only, and an earlier meal added as a correction with its stock taken out by hand; any past day; leftovers dated from the day of logging.
- **Why:** last night's dinner is often logged the next morning, and the food is gone from the kitchen whenever it is written down. A week covers what people remember, and further back stock has likely been counted again, so taking from it would be wrong. Food cooked on Monday is a day older on Tuesday, so dating it from Tuesday would call it good for too long.
- **Given up:** a meal older than a week is only corrected, with stock changed by hand. Stock taken for an earlier day comes from the packages there now, which may not be the ones used then.
- **Affects:** F15, F10, F10a.

## 2026-12-29: Fruit and vegetables are what is in their two categories
- **Decision:** a food counts as fruit or vegetables when it is inside the household's Fruit or Vegetable category ([B20](../features/b-foods/prd.md#b20-special-categories)), at any depth. There is no tag or yes or no on a food, and nothing is guessed: only the household puts foods in.
- **Alternatives:** tags of nutrition's own on products and categories, pre-filled from a source's category codes; a yes or no on every product; the categories, with the codes pre-choosing them on a new product's form; the app putting matching foods in by itself.
- **Why:** one way of grouping foods is enough to learn: the household already makes categories, fills them and browses them, and one "Apples" category inside Fruit answers for every apple. A yes or no on each product is one more thing to fill in. Without guesses there is nothing to confirm, nothing that changes because a rule did, and no rule data to keep up.
- **Given up:** nothing counts until someone puts it in, so fruit and vegetables read low at first, and the app can't say that they do: a food in neither category looks like one that isn't fruit. The catalog knows two words from nutrition. A food can't be taken out of the group while it stays in a category inside one of the two.
- **Affects:** I3, I2, F7, B11, B20, L10. Supersedes the decisions of 2026-12-19 on separate food groups and pre-filled tags, of 2026-12-26 on working out matches, and of 2026-12-29 on matching codes and on categories that disagree.

## 2026-12-29: USDA search uses a local database of Foundation Foods
*Foundation Foods only is superseded: [SR Legacy is searched too](#2027-01-01-usda-search-covers-sr-legacy-too-after-foundation-foods).*

- **Decision:** the food form searches a copy of USDA FoodData Central's Foundation Foods, downloaded by a script into a SQLite database of its own. The adapter is a source behind a small interface, served by the host; no module knows about it. The script reads USDA's JSON download and is written against it, not ported.
- **Alternatives:** call USDA's API; commit the data as a file in the source; put it in a module's tables; take SR Legacy too.
- **Why:** a local copy needs no API key, has no rate limit, sends nothing about the household anywhere and works offline. A database of its own can be rebuilt or deleted without touching the household's data, and the search can be changed or moved into the app once it has proved useful. Foundation Foods are USDA's newer, maintained set; SR Legacy was last released in April 2018 (checked 2026-12-29).
- **Given up:** a few hundred foods, many without energy or carbohydrate, where SR Legacy has thousands. A new install runs one command before the search works, and a newer release is taken by changing the script.
- **Affects:** B4; [sources/usda-fdc](../../sources/usda-fdc/README.md). Supersedes, for USDA, that its foods are a file of the source ([below](#2026-12-26-nutritions-built-in-data-is-files-in-the-module)) and that openplate's build script is ported ([licensing](licensing-and-reuse.md#2026-12-20-build-from-scratch-on-libraries-port-grocys-stock-rules-and-openplates-usda-build)).

## 2026-12-29: Choices made while building corrections, not yet confirmed
- **Decision:**
  - A meal from a template can't be added to a past day.
  - A portion that is corrected counts as not weighed. Plates are marked as weighed only while cooking.
  - A meal added to a past day is made as large as what was eaten, with nothing over for later.
  - Taking a meal off a past day asks first. Off a day to come it doesn't.
- **Alternatives:** fill a template from what is in the house now; a "Plates weighed" tick on the correction too; ask for how much was made; remove without asking.
- **Why:** a bowl is filled from today's house, which says nothing about what was eaten then. A typed correction is from memory. Stock isn't touched, so what a past meal made goes nowhere. Removing it deletes what was saved of its nutrition, and adding it again values it with the values of now.
- **Given up:** a template meal nobody planned is added as a recipe or as its foods, and a plate weighed but typed afterwards reads as guessed.
- **Affects:** F10a, F11, F14.

## 2026-12-29: Choices made while saving days, not yet confirmed
- **Decision:**
  - Undoing a forgotten meal of a saved day leaves that day's grams as the meal had them when cooked or eaten.
  - A cooked batch's values, once deleted, are not brought back: if undoing an eaten meal returns its leftovers to stock, they count with the recipe's values of now.
- **Alternatives:** send the grams to nutrition again on undo; keep the values for as long as an undo is possible.
- **Why:** the plan keeps the grams after an undo, and the saved day follows the plan. An undo can come at any time, so waiting for it would keep every batch's values for good.
- **Given up:** an undo doesn't put a saved day back as it was first saved, and leftovers brought back late are valued as the recipe is now.
- **Affects:** F8a, F10, E4.

## 2026-12-29: A saved day keeps each named food with its name
- **Decision:** a saved dish keeps the same things a cooked batch does (the foods that lack a value or make it a range by ID, and how wide each makes it), and beside them what each of those foods was called.
- **Alternatives:** names only, with a yes or no for "has a generic ingredient"; IDs only, as a cooked batch has.
- **Why:** history is shown as it was, so a later rename must not show. A week can hold saved days and days to come, and both must add up the same way: by ID, with the generic food that makes the week a range and by how much.
- **Given up:** a name is stored once for every dish that names it, and a week that mentions a renamed food shows the old name.
- **Affects:** F6a, F10, F11; `nutrition_snapshot_dish`.

## 2026-12-29: Food groups are matched by Open Food Facts category codes, not by name (superseded by [the two categories](#2026-12-29-fruit-and-vegetables-are-what-is-in-their-two-categories))
- **Decision:** the built-in match rules list Open Food Facts category codes only. Fruit and vegetables are the fresh, frozen, canned and dried fruit and vegetable categories; potatoes, sweet potatoes, cassava, taro and juices are excluded. There are no rules on words in a food's name.
- **Alternatives:** name words from Open Food Facts' category taxonomy, which has them in English and Dutch; words written by hand.
- **Why:** the taxonomy is under ODbL, which would bind a list derived from it, and words from memory are invented data with no source. Codes are facts that can be checked against the taxonomy. A food with no code is tagged by hand, once, or through its category.
- **Given up:** loose fruit and vegetables, and anything typed in without a barcode, don't count until someone says so, so the fruit and vegetable flag can read low. I3's and L10's name matching waits for a source with a licence that allows it.
- **Affects:** I3, L10; `food-group-matches.json`.

## 2026-12-29: Categories that disagree about a food group give no answer (superseded by [the two categories](#2026-12-29-fruit-and-vegetables-are-what-is-in-their-two-categories))
- **Decision:** when a food's nearest categories disagree and nobody has picked, it is neither in the group nor out of it, so a flag that depends on it says "not checked" and names it, until the food gets its own answer.
- **Alternatives:** count it as not in the group; fall back to the match rules.
- **Why:** "no" would be a guess that reads as a fact (unknown is not low, F7), and a guess must not overrule what the household said about the categories. Answering on the food takes one tap.
- **Given up:** one unanswered food can leave a week's flag unchecked.
- **Affects:** B6, I3, F7.

## 2026-12-29: A cooked batch names the foods behind its values by ID
- **Decision:** what is kept with a cooked batch names the foods that lack a value or make it a range by their ID, and keeps how wide each generic ingredient makes each nutrient.
- **Alternatives:** keep their names and a yes or no for "has a generic ingredient", as a saved day does.
- **Why:** leftovers are planned like any meal. Their badges name the food that lacks a value and the week says which generic food makes it a range, the same as for a recipe not yet cooked. A renamed food is shown by its new name. A saved day keeps names because it is history, shown as it was.
- **Given up:** a few more columns, and a food deleted since is named only as long as the catalog still knows its ID.
- **Affects:** D12, E4, E6, F11; `nutrition_cook`.

## 2026-12-28: Choices made while building meal shares and skipping, not yet confirmed
- **Shares are followed closely, not exactly:** a meal may move by a few percent of the day to fit protein, carbs and fat.
- **With no shares set,** portions are as without them, and a skip counts as an equal part of the day.
- **Anyone who may plan meals** says who skips, as with who eats; shares are each person's own, like targets.
- **A meal in a slot with a share of 0** isn't automatic: it starts as the usual portion.
- **Shares scaled up** because a slot was removed are shown as whole percentages that add to 100.
- **Someone who skips a slot starts unticked** when a meal is added there, so that adding it doesn't end their skip unnoticed.
- **"Skip" is offered from a slot's "+",** not from "Add to plan", which starts from a recipe.
- **A meal everyone on it skips is removed,** under a button that says "Remove and skip", as a meal needs someone eating it. The alternative, keeping an uneaten meal, would leave it in the stock check with no portions.
- **Why:** each is the plainest reading of F2a and F3a where they don't say.
- **Affects:** F2a, F3, F3a.

---

## 2026-12-28: Each person spreads their day over the meals, and a meal can be skipped
- **Decision:** a person may set a share of their day for each meal slot, and automatic portions follow it. Skipping a meal means eating it without logging it: the meal takes its share of every target of that day, in the portions, the day's marks and the week. A slot merely left empty holds nothing back. With no shares set, portions are worked out as without them, and a skip counts as an equal part of the day.
- **Alternatives:** (1) no skipping: leave the slot empty. (2) Guess or ask what the skipped meal held. (3) Hold back the share of every empty slot. (4) Follow the shares exactly. (5) One set of shares for the household.
- **Why:** someone who eats out would otherwise be told to eat the whole day in their other meals. What a takeaway holds is unknown, and unknown is never guessed. An empty slot may well mean nothing is eaten then, so only the person can say it is eaten elsewhere. Fixed shares would leave little room to balance protein, carbs and fat, which are what the day is judged on. People in one household spread their days differently.
- **Given up:** shares are the same every day of the week. A day with a skipped meal is judged on less than the whole day, and the guideline's flags leave it out. A half-planned day has bigger portions until it is filled in or skipped.
- **Affects:** F2a, F3, F3a, F6, F6a, F7, F10, I1; `planner_slot_share`, `planner_skip`, `nutrition_snapshot_person`. Supersedes, in [how automatic portions are worked out](#2026-12-26-how-automatic-portions-are-worked-out-its-turning-down-shares-per-slot-is-superseded-by-meal-shares), the turning down of shares per slot.

---

## 2026-12-28: Choices made while building automatic portions on screen, not yet confirmed
- **A portion that can't be automatic** (no nutrition, no energy target, a single food) starts as the usual portion, under that name. A meal already holding an automatic portion that can't be worked out any more keeps its grams, with no label.
- **"Set by you"** shows only where there is something to go back to: "Back to automatic", or "Back to usual" for a person with a usual portion.
- **A template's panel** fills the box of someone who isn't automatic with one bowl, labelled "Usual portion". Each person's amounts of a bowl's foods are rounded to whole grams, under 10 g to 0.1 g.
- **"Make about"** follows the portions where one is automatic, or was when the meal was saved: nobody chose that batch, so typing over such a portion isn't refused as too much for it. A batch that only typed and usual portions make is left as it was (F4).
- **Why:** each is the plainest reading of the designs and F3 where they don't say.
- **Affects:** F3, F4, F14.

---

## 2026-12-28: A cook fixes the portions as they were before stock changed
- **Decision:** when a planned meal is cooked, the automatic portions of the meal and of those eaten from its batch are worked out before anything is taken from stock. The meals eaten from the batch store those, and a portion cooked with that amount stays automatic, so undoing the cook frees it.
- **Alternatives:** work them out again when the meal is marked, after the deduction.
- **Why:** a category's values are those of its products in stock, so the deduction can change them. The person confirmed the cook against the numbers they saw.
- **Given up:** one more value carried in the cook's workflow.
- **Affects:** F3, F8, F8a.

## 2026-12-26: The week's breakdown is a panel
- **Decision:** "See breakdown", and a person's week card on a phone, open a panel titled with the person's week, like a planned meal's. It has what could be over a target and why, the average energy and the grams of protein, carbs and fat, then fibre, sugars, saturated fat and salt as plain figures a day, and "How exact is this?".
- **Alternatives:** a fold in each person's week row.
- **Why:** a phone has a card per person and no row to unfold, and one panel serves both widths.
- **Given up:** two people's weeks side by side in detail.
- **Affects:** F6, F6a, F7, F11.

## 2026-12-26: Choices made while building targets and the plan's totals, not yet confirmed
- **Decision:** chosen by the builder where no requirement or design said, for the user to confirm or change:
  - A week's figure against a target counts only the complete days that have that target. A week with targets and no complete day is "data missing".
  - The rings are drawn only when protein, carbs and fat are all known for the days counted.
  - The energy target's box is in the person's unit and kept in kcal. A box left as it was keeps its saved amount exactly.
  - The plan's "Change" link opens settings on the personal tab.
  - A day gone by says it has no saved nutrition until days are saved (F10).
- **Alternatives:** averaging every complete day against the average of the targets it has; rings with a gap for what is unknown.
- **Why:** an average and its target should be of the same days, and a ring of two parts would read as the whole.
- **Given up:** a day from before a target was set is left out of that week's average.
- **Affects:** F6, I1.

## 2026-12-26: Energy is kJ by default in Australia and New Zealand
- **Decision:** until a person chooses, energy shows in kJ in a household whose country is Australia or New Zealand, and in kcal everywhere else.
- **Alternatives:** kcal everywhere until chosen.
- **Why:** packs there state energy in kJ, with kcal only as an optional addition ([Food Standards Code, Standard 1.2.8, section 6(1)(d)](https://www.legislation.gov.au/F2015L00395/2026-04-30/2026-04-30/text/original/epub/OEBPS/document_1/document_1.html), as in force on 30 April 2026, read on 26 December 2026). L5 takes the default from the country.
- **Given up:** other countries that may label in kJ are not listed until their rules are checked.
- **Affects:** L5.

## 2026-12-26: Choices made while building nutrition's first screens, not yet confirmed
- **Decision:** chosen by the builder where no requirement or design said, for the user to confirm or change:
  - The food form's energy box is in the person's unit: in kJ for someone who reads kJ, kept in kcal. A box left as it was keeps its saved value exactly.
  - A box left as it was also keeps where its value came from; a typed one counts as copied from the label.
  - For a food measured in grams, a value over 100 g, or 900 kcal, per 100 g is refused. A food measured in ml has no such limit.
  - The switch in settings takes effect on Save, like the other settings.
  - "Energy unit" is left out while nutrition is off.
- **Alternatives:** a kcal box for everyone; a switch that saves on touch.
- **Why:** L5 shows energy in the person's unit and packs print their own, so a kcal box would mean converting by hand. The rest is the smallest choice that keeps what the person typed.
- **Given up:** energy typed in kJ is rounded to a thousandth of a kcal.
- **Affects:** A4, B3, L5.

## 2026-12-26: Choices made while building a category's range, not yet confirmed
- **Decision:** the form says what the designs don't show. A row that had to look past the stock, since the fallback is chosen for each nutrient, says so under its figure. Three more lines stand under the title: without the stock module "From all 3 products you have listed."; with products in stock of which none has values "None in stock has values: …"; and a product with no density is listed as "measured in ml, with no density". A recipe's dish inside a category has no values until recipe nutrition is built. A category that is not saved yet shows nothing.
- **Alternatives:** one line for the whole range, or "None in stock" whenever the range covers every product.
- **Why:** either would say something untrue about where a figure comes from.
- **Given up:** wording nobody has drawn.
- **Affects:** B5, B5a, B11, the category form.

## 2026-12-26: A dish's food-group grams are saved as a range
- **Decision:** the grams of a food group per 100 g are saved with cooked batches and ended days as a minimum, average and maximum.
- **Alternatives:** one number, the average.
- **Why:** a category may hold foods in and out of the group, and a flag that could go either way must stay so once the day is saved.
- **Given up:** three columns where one would do for most dishes.
- **Affects:** E4, F7, F10; `nutrition_cook_group`, `nutrition_snapshot_group`.

## 2026-12-26: A day shows rough marks, the week shows the numbers
- **Decision:** a day shows each person only a mark for energy, protein, carbs and fat (on target, close, off, or data missing with the food that lacks a value), and no nutrition numbers. The figures, ranges, guideline flags and accuracy notes are shown for the week. This limits the screens only: each day's exact values are still calculated, saved when the day ends, and returned by the API.
- **Alternatives:** (1) each day in full, in a panel behind its marks. (2) Not calculating or keeping daily values at all.
- **Why:** the aim is a balanced week, and numbers per day invite people to fine-tune every meal. A rough mark is enough to see which day to change. Whether people miss the numbers is only known once they use it, so the exact values are kept: showing them later is then a change of screen, with the history already there.
- **Given up:** someone who wants a day's exact figures can't see them in the app, nor why a day is marked off beyond its direction. Anyone can still work out a meal's energy from its grams and the recipe's nutrition per 100 g: this is a nudge, not a lock.
- **Affects:** PRD sections 3 and 4; F6, F6a, F7, F10, F11, H1. Where earlier decisions speak of what a day's total or flag shows, the week shows it.

## 2026-12-26: How automatic portions are worked out (its turning down shares per slot is superseded by meal shares)
- **Decision:** for one person and one day, the portions of the recipe meals still to be cooked, and of leftovers from a batch still to be cooked, are chosen together so that the day comes as close as it can to their targets for kcal, protein, carbs and fat. Closeness is the sum of the squared relative misses, kcal counting four times; only targets count, so no minimum or limit changes a portion. A small pull towards an equal share of the energy settles what the targets leave open. The result is rounded to 10 g, and is 10 g when the fixed meals already reach the energy target. It needs an energy target. A single food, leftovers of a cooked batch, and anything cooked, eaten or typed count as fixed.
- **Alternatives:** (1) one factor for all meals, aimed at the energy target alone. (2) A share of the day per meal slot, set by the household. (3) Sizing single foods too.
- **Why:** one factor ignores protein, carbs and fat, which F3 names. Shares per slot are a setting nobody asked for. People choose the size of an apple by the apple, and what is left of a cooked batch is what it is. With one meal planned it gives the one huge portion F3 wants.
- **Given up:** the numbers can't be checked in one's head, and a day's meals aren't given sizes by habit (a small breakfast).
- **Affects:** F3, F14.

## 2026-12-26: Automatic portions are worked out when the plan is read
- **Decision:** an automatic portion is computed each time the plan is read. The grams stored with it are the last saved result, used when the day can't be balanced or the nutrition module isn't there. Cooking, eating and the day's end store the grams of that moment.
- **Alternatives:** store the results and rewrite them when a meal, recipe, food, target or the stock changes.
- **Why:** rewriting needs the planner to follow the events of four modules, and every scan would change rows of the plan, so that a meal someone has open is refused as changed. Values that can be computed aren't stored ([ERD section 6](../erd.md#6-rules-every-module-follows), rule 9).
- **Given up:** reading a week costs more, and a planned portion can shift by some grams after shopping.
- **Affects:** F3, F4, F9, `planner_portion.origin`.

## 2026-12-26: When a day is on target, close or off (its incomplete days are superseded by [bounds for missing values](#2027-01-01-a-missing-value-counts-as-the-most-it-could-be))
- **Decision:** within 10 % of a target is on target, within 20 % close, beyond that off. Each person can change both percentages in their own settings, one pair for energy, protein, carbs and fat. They apply to every day shown, past ones too. A minimum is missed only from below and a limit only from above. A range is judged at both ends; if they differ, a day shows the mark of the average, and the answer also says it could be another. With part of the value unknown, only what the known part already settles is marked. The week compares sums over complete days that have a meal, and names the incomplete ones it leaves out.
- **Alternatives:** (1) **Exact targets,** which a plan in steps of 10 g always misses. (2) **The same 10 % and 20 % for everyone.** (3) **A pair for each nutrient,** or for above and below. (4) **Percentages with a start date,** like targets.
- **Why:** how far off still counts as fine depends on how strictly a person tracks, so no fixed number suits everyone; the defaults mean nobody has to choose. One pair can be explained in one line beside the plan. A target is what someone aimed for on a day, so past days keep theirs; the percentages only colour a day, and one rule for all the days on screen keeps their marks comparable. A day with nothing planned says nothing about the week.
- **Given up:** two people's marks can mean different things: the same miss can be green for one and yellow for the other. A past day's mark can change when its person changes the percentages, though its values and targets don't. One pair fits every nutrient equally badly. A day's mark doesn't show that a range could change it.
- **Affects:** F6, F6a, I1; `nutrition_person_settings`.

## 2026-12-26: What a target can be, and who sets it
- **Decision:** kcal, protein, carbs and fat are amounts to aim for. Fibre and fruit and vegetables are minima; salt, saturated fat, total fat and sugars are limits, of which saturated and total fat can be a share of energy. The guideline fills the ones it has when a person turns nutrition on, and there is no built-in number for kcal, protein, carbs, fat or sugars. A removed target is a row without an amount. Each person sets their own, so having targets takes a login; an organiser who wants to track someone else makes an account for them.
- **Alternatives:** protein as a minimum; every target as a grams amount; organisers setting everyone's, or those of people without a login.
- **Why:** protein is one of the four amounts a day is balanced on, and eating far more of it than planned is a miss as well. WHO's fat limits are shares of energy, and turning them into grams would freeze them at one day's intake. What someone aims for is their own business. One rule for everyone needs no extra permission and no second screen, and an extra account covers the rest.
- **Given up:** a day well over its protein is marked off, and a low protein target can pull automatic portions below the energy target. Tracking a young child's nutrition takes an account for them. Fat can have an aim and a limit that contradict each other; both are shown.
- **Affects:** A4, I1, I2, `nutrition_target`.

## 2026-12-26: The known part of a dish counts in totals as "at least" (superseded by [bounds for missing values](#2027-01-01-a-missing-value-counts-as-the-most-it-could-be))
- **Decision:** when some ingredient lacks a nutrient, the dish's own page says that nutrient is unknown and why (E6), but the part that is known goes into the totals as "at least". It is saved that way with cooked batches and ended days.
- **Alternatives:** leave the whole dish out of that nutrient's total.
- **Why:** a stew whose pinch of herbs has no kcal would otherwise take all its energy out of the day, and "at least 300 kcal" would be true but useless. A limit the known part exceeds would go unnoticed.
- **Given up:** one more field on saved values, and "at least" doesn't say how much is missing.
- **Affects:** E6, F6, F7, `nutrition_cook_value`, `nutrition_snapshot_value`.

## 2026-12-26: Which days, and whose grams, are saved
- **Decision:** days are saved from the first day someone in the household has nutrition on, but not before the day saving was first installed, one after the other, whether or not the meals were marked cooked. A saved day has the grams of the people who had it on. Marking a forgotten meal of a saved day updates who ate and how much; the dish's saved values stay.
- **Alternatives:** save every household's days, and everyone's grams, in case nutrition is turned on later; also save the days from before saving was installed; count only meals marked cooked.
- **Why:** what people ate can be health data, so what nobody asked to track isn't kept by nutrition. The plan is the record, and people forget to mark meals. Days from before saving was installed would get values worked out from today's recipes and stock, not their own.
- **Given up:** someone who turns nutrition on sees no figures for earlier days, and nor do days planned with nutrition on before saving was installed.
- **Affects:** A4, F10, `nutrition_household_settings`, `nutrition_snapshot_day`, `nutrition_snapshot_eaten`.

## 2026-12-26: A food-group match is worked out, not stored (superseded by [the two categories](#2026-12-29-fruit-and-vegetables-are-what-is-in-their-two-categories))
- **Decision:** whether a food counts as fruit or vegetables is worked out when needed: the household's answer on the food, else what its categories give it, else the built-in rules applied to its source's categories and its name. Only the household's answers are stored.
- **Alternatives:** store every match as an unconfirmed tag when a food is created.
- **Why:** foods already in the list would need a job to tag them, and each correction of the rules another. Values that can be computed aren't stored, and ended days keep theirs in the snapshot.
- **Given up:** a better rule can change today's flags without anyone touching the food.
- **Affects:** I3, `nutrition_food_group_tag`.

## 2026-12-26: Nutrition's built-in data is files in the module
- **Decision:** nutrients, the guideline and food groups are versioned files in the nutrition module, checked when they are loaded, not database tables.
- **Alternatives:** tables filled by migrations; a shared `data/` folder that the module may not import.
- **Why:** nobody edits them in use, and a module's folder is complete on its own ([ERD section 10](../erd.md#rules-that-keep-modules-separable)).
- **Given up:** correcting a rule takes a release.
- **Affects:** [erd.md](../erd.md) sections 8 and 10; I2, I3.

## 2026-12-26: Nutrition uses the finished weight recipes gives
- **Decision:** nutrition per 100 g divides by the finished weight as the recipes module states it, weighed or estimated. In the estimate a millilitre with no density counts as 1 g. An assumed density makes a line's nutrients a range, but not the weight.
- **Alternatives:** work out the estimated weight again in nutrition as a range over the assumed densities.
- **Why:** one recipe has one finished weight: the portions, the batch and the nutrition must agree on it. The estimate already ignores evaporation, which is the larger error, and the recipe says it is estimated.
- **Given up:** the range of a recipe with an assumed density is a little narrower than it could be.
- **Affects:** E3, E4, B8a.

## 2026-12-26: Nutrient values are stored to 0.001 and calculated unrounded
- **Decision:** a food's value per 100 is stored as whole thousandths of its unit, as amounts are, and more than 3 decimals typed are refused. A source's longer value is rounded when it is suggested. Calculations use ordinary floating-point numbers and round once, to 0.001, when a value is saved or leaves the module.
- **Alternatives:** exact decimals throughout; 6 decimals.
- **Why:** labels and USDA give at most a few decimals, and the nutrients on the list are grams and kcal. Unlike stock, nothing is added and subtracted over and over, so no error builds up. A micronutrient added later gets its own unit (mg, µg).
- **Given up:** a sum can differ from its shown parts in the last digit.
- **Affects:** B3, [erd.md](../erd.md) section 9.

## 2026-12-24: People who eat different bowls have separate meals
- **Decision:** a meal from a template is one bowl, the same for everyone who eats it, and a swap is for all of them. Someone who wants another food gets a meal of their own: the template is added again with only them ticked, and each meal is planned and cooked by itself. This is for now; the design has a tab per person.
- **Alternatives:** (1) one meal with a dish per different bowl, cooked one after the other. (2) The same, cooked in one session, with shared foods listed once and each swapped food marked with who it is for.
- **Why:** cooked one after the other, the shared rice would be asked for twice. One session is how people cook, but it has no design yet, and it isn't clear how it would look for more than two people. Separate meals need nothing new.
- **Given up:** the plan shows two meals where the household sits down to one, and the rice is in both.
- **Affects:** F8, F14, `planner_dish`. A meal still stores its dishes apart, so one meal of several bowls can be added later.

## 2026-12-24: A bowl is filled with foods that cover everyone eating it
- **Decision:** a food fills a part when what earlier meals leave of it covers everyone who eats the meal: soonest date first, then frozen, then food past its date. If none does, the part takes the food there is most of and says how much is short; if there is nothing at all, it takes one that isn't in the house. An optional part is left out unless a food covers everyone. A portion is the sum of the person's amounts, a millilitre counting as a gram, unless it is typed or worked out from their targets (F3); the panel asks for no "Make about".
- **Alternatives:** any food with something left counts as in the house; boxes for each person's grams, as for a recipe.
- **Why:** a bowl that runs out halfway isn't filled. The template already says how much one person gets.
- **Given up:** an almost sufficient food that has to be eaten first can be passed over for one that covers everyone.
- **Affects:** F3, F4, F14.

## 2026-12-24: A bowl belongs to its meal
- **Decision:** once planned, who eats a bowl and how much can change, but not its foods: the meal is removed and added again. Removing the meal deletes the bowl's recipe and dish too.
- **Alternatives:** swapping foods in a planned meal; keeping the recipe.
- **Why:** it is the rule for every planned meal, and a recipe that is listed nowhere would be left behind with nothing to reach it.
- **Given up:** changing one food means filling the bowl again.
- **Affects:** F14, `recipes_recipe.from_template_id`.

## 2026-12-24: A template is filled with food past its date only as a last resort
- **Decision:** when a meal from a template is filled, a food that will be past its date on that day is a last resort, and is marked as such. Whether to use it is asked before cooking, not when planning (D7a).
- **Alternatives:** strictly soonest date first, past dates included; never fill with such a food; ask when planning.
- **Why:** it is [the rule cooking follows](stock.md#2026-12-24-food-past-its-date-is-a-last-resort-and-the-person-is-asked-before-cooking), so the plan and the cook agree. Whether old food is still good is judged when it is about to be used.
- **Given up:** a bowl can be planned around a food that is then turned down just before cooking.
- **Affects:** D7a, F14.

## 2026-12-24: Choices made while building a meal from a template, not yet confirmed (its last choice, on dates, is superseded by [the leftovers category](recipes.md#2026-12-27-every-dish-is-in-the-leftovers-category-superseded-by-the-leftovers-shelf-life))
- **Decision:** chosen by the builder where no requirement or design said, for the user to confirm or change:
  - The bowl shows a food's first date as "Date 26 Dec". The design says "use by" for any food, but a date may also mean "best before", and the two aren't the same (D7a).
  - When who eats or the day changes, the bowl is filled again and the swaps stay.
  - A food in one place of a part isn't offered in its other places. Swapped into two parts, it is checked for each part by itself; the plan's own check (F9) then counts both.
  - A part without instructions becomes a step that names its foods.
  - The meal's recipe can be read and cooked, but not edited.
  - A food that was deleted, or whose recipe contains itself, isn't offered.
  - The dish takes its dates from the template's newest dish that has a date type.
- **Alternatives:** "use by" on every date; dropping the swaps when the bowl is filled again; adding up a food over all parts while choosing.
- **Why:** each is the smallest choice that doesn't mislead or lose what the person did.
- **Given up:** a food swapped into two parts can look sufficient in the panel and then be short on the plan.
- **Affects:** D7a, E12, F9, F14.

## 2026-12-24: The cook confirmation of a planned meal asks who ate
- **Decision:** cooking a planned meal shows a box of grams for each person in the household, filled in from the plan; an empty box means they didn't eat. Saving makes these the meal's portions, and their sum is what was eaten: the rest of what was made is leftovers. A meal of a later day can be cooked too, and stays on its day.
- **Alternatives:** the one "Eaten now" amount used without a plan; cooking only today's and past meals.
- **Why:** the plan is the record of who ate what, and food is often cooked ahead.
- **Given up:** cooked ahead, the meal's own portions count as eaten when saved, so they aren't in stock until the day they are eaten.
- **Affects:** F2, F8; the cook confirmation.

## 2026-12-24: Leftovers are eaten only once their batch is cooked
- **Decision:** a meal of leftovers can't be marked eaten until its batch is cooked. Once it is, the grams still free are what was made, less what was eaten then and what other meals take from it; before, they are the planned extra.
- **Alternatives:** eating leftovers of an uncooked batch, taken from whatever stock has of the dish.
- **Why:** there is nothing to eat before it is cooked, and after it the real weight is known.
- **Given up:** someone who forgot to mark the batch has to do that first.
- **Affects:** F5, F8.

## 2026-12-24: Leftovers come out of the extra first
- **Decision:** a meal eaten from a batch takes from what is made beyond the cook's own portions; the batch grows only for what the leftovers need beyond that.
- **Alternatives:** every planned leftover makes the batch bigger, on top of the extra.
- **Why:** someone who makes a recipe twice over to have leftovers expects the planned leftovers to be those, not to cook more.
- **Given up:** extra meant for something else, such as the freezer beyond the planned leftovers, has to be added by raising the multiplier.
- **Affects:** F4, F5.

## 2026-12-24: "Make about" is how many times the recipe is made
- **Decision:** the meal's panels take a multiplier and show the grams it yields, in place of a box for grams. The recipe is picked from a searchable list of those with a finished weight, measured or estimated. Chosen while building, not yet confirmed: it starts at 1 (also when the portions are few), a multiplier too small for the meals is refused and not raised by itself, the food is picked from the same kind of list, and opening a planned meal shows the same multiplier.
- **Alternatives:** grams, starting at the sum of the portions.
- **Why:** a cook thinks in "one and a half times the recipe"; the grams show what that gives. Without a finished weight there is nothing to show, so such a recipe isn't offered.
- **Given up:** a recipe with no weight can't be planned until one is typed on it. A small meal keeps the rest of a whole recipe unless a smaller multiplier is typed.
- **Affects:** F4; the add panel's design.

## 2026-12-24: Choices made while building the plan, not yet confirmed
- **Decision:** chosen by the builder where no requirement or design said, for the user to confirm or change:
  - Leftovers are offered from batches planned up to 7 days before the meal.
  - Anyone who may write to the plan plans meals; meal slots, the first day of the week and usual portions are an organiser's.
  - A new household's slots are Breakfast, Lunch, Dinner and Snacks, in its language.
  - In the stock check a meal that is short still takes what there is, optional ingredients are used up but never counted as missing, packages expired today are left out, and without the recipes module nothing is checked.
  - A planned meal opens in the same kind of panel as adding one; a past or cooked meal's plan is only shown.
  - Cooking, eating and undoing are done in that panel, on past days too, and wait until changes typed there are saved, since they act on the saved plan.
  - Eaten asks about each package past its date in the panel itself, with nothing picked beforehand; cooking asks on a page of its own.
- **Alternatives:** leftovers from any batch ever planned; planning for organisers only.
- **Why:** each is the smallest choice that lets the plan be used. A batch older than a week is unlikely to still be in the fridge, though no source was checked for that.
- **Given up:** older frozen leftovers can't be planned as leftovers, only as a food.
- **Affects:** F1, F5, F9, L4.

## 2026-12-24: The planner's first build covers a meal from plan to history
- **Decision:** planning, portions, leftovers, cooking, undo, the stock check and looking back are built; correcting a past day (F10a) waits. A forgotten meal of a past day can still be marked cooked or eaten.
- **Alternatives:** all of F at once; no changes at all to a past day.
- **Why:** correcting mostly corrects nutrition, which isn't built, but a meal not marked in time would leave stock wrong.
- **Given up:** who ate on a past day can't be changed yet.
- **Affects:** F8, F10, F10a.

## 2026-12-24: The batch is the sum of the portions, plus any extra
- **Decision:** grams are filled in per person in the add panel, and what is made above their sum is extra to keep.
- **Alternatives:** the design's one finished weight with no portions shown.
- **Why:** F4 makes the batch what will be eaten plus what is kept.
- **Given up:** a little more to fill in than a recipe's own weight; the design needs the portion boxes.
- **Affects:** F3, F4.

## 2026-12-24: Usual portions are set by an organiser, and none is built in
- **Decision:** each person's usual portion is a box on the Members card that only an organiser changes. While it is empty, the grams are typed for each meal. Everyone starts ticked as eating.
- **Alternatives:** each person sets their own in personal settings; a built-in number of grams.
- **Why:** someone without a login can't set their own, and no source says what a portion is.
- **Given up:** until the boxes are filled in, every meal's grams are typed.
- **Affects:** F2, F3.

## 2026-12-24: A food can be added to a meal; a meal isn't moved
- **Decision:** the add panel offers Recipe, Leftovers and Food. To move a meal, remove it and add it again.
- **Alternatives:** only the design's two choices; drag or a "Move" action.
- **Why:** F1 asks for single foods, which the design's week shows but its panel can't add. No requirement asks for moving.
- **Given up:** moving takes two steps.
- **Affects:** F1; the add panel's design.

## 2026-12-24: Eating can be undone like a cook
- **Decision:** leftovers or a food marked eaten can be undone under the rules of undoing a cook.
- **Alternatives:** only cooks can be undone, as F8a first had it.
- **Why:** a mistaken tap would otherwise leave stock wrong.
- **Given up:** stock needs an operation to take back an eaten amount.
- **Affects:** F8, F8a.

## 2026-12-24: A meal's dishes are stored apart from the meal
- **Decision:** a cook entry has rows of dishes, each with its recipe, extra and cook, and each portion names its dish. The first build always has one.
- **Alternatives:** a recipe and a cook on the entry itself; one recipe with per-person ingredient rows.
- **Why:** one person's swap in a template meal (F14) makes two dishes in one meal, and an entry with one cook couldn't record both. Storing it now needs no later migration of the plan.
- **Given up:** one more table and join before anything needs more than one dish.
- **Affects:** F5, F8, F14.

## 2026-12-23: Nutrition is shared only among the people who have it on
- **Decision:** a person with nutrition on sees their own figures and those of everyone in the household who has it on. A person with it off sees no nutrition for anyone, and their own figures are shown to nobody; turning it off hides them from then on (A4).
- **Alternatives:** (1) **Everyone in the household sees everyone's figures,** whether or not they track nutrition themselves. (2) **Anyone who ever set up nutrition stays visible** after turning it off.
- **Why:** a person who hasn't set up nutrition has no figures to show, and someone who turns it off has stopped tracking, so their figures would only mislead. Hiding all nutrition from someone with it off keeps the product principle "nutrition is optional" ([principle 13](../../web/docs/principles.md#13-nutrition-stays-out-of-sight-until-its-on)): their screens show no kcal, targets or ranges.
- **Given up:** a person with nutrition off can't look at a partner's totals, for instance to help plan a meal for them, without turning it on.
- **Affects:** A4, F6, H1; the settings and nutrition-off [designs](../../web/docs/README.md#the-designs).

## 2026-12-19: Food-group tags are pre-filled and count before they're confirmed (superseded by [the two categories](#2026-12-29-fruit-and-vegetables-are-what-is-in-their-two-categories))
- **Decision:** food-group tags are pre-filled from built-in rules (Open Food Facts categories, USDA food categories, name words), count straight away, and are marked unconfirmed until the household confirms or removes them. Flags say how many unconfirmed tags they rest on.
- **Alternatives:** households tag each food by hand (the earlier I3); pre-fill but count only confirmed tags.
- **Why:** in the author's glue service all 197 food-group guesses are still unconfirmed: people don't tag by hand. Counting only confirmed tags would leave the fruit-and-veg flag permanently "not checked". The user's rule is to pre-fill published data rather than ask for it.
- **Given up:** a wrong guess affects flags until someone notices it; the flag's note about unconfirmed tags is the safeguard. The match rules are one more data set to build and maintain.
- **Affects:** I3, F7, B11, L10.

## 2026-12-19: Each nutrient is calculated on its own; unknown is never zero (what a missing value does is superseded by [its bounds](#2027-01-01-a-missing-value-counts-as-the-most-it-could-be))
- **Decision:** a missing value for one nutrient makes only that nutrient unknown, naming the ingredients that lack it. Day totals show the known part as "at least". A guideline limit is flagged only if the known part already exceeds it, and a minimum is met only if the known part reaches it; otherwise "not checked". Automatic portions don't balance a day for a person when a meal they eat has an unknown value for one of their targets.
- **Alternatives:** a recipe can't be calculated at all if any value is missing (how E6 read before); treat missing values as zero; estimate them.
- **Why:** fibre isn't required on EU labels, so many Open Food Facts products lack it, and the author's Tandoor foods have only kcal and macros: blocking whole recipes on one missing value would leave most recipes without kcal. Treating unknown as zero makes the fibre flag cry wolf and hides salt. The author's glue service arrived at the same rule ("unknown is not low"). Balancing portions around a meal of unknown kcal would overfill the other meals, which the glue service also found.
- **Given up:** more states to show and test (known, at least, unknown), and some flags will say "not checked" until values are added.
- **Affects:** E6, F3, F6, F7, F10, F11, H1.

## 2026-12-19: The built-in guideline is WHO's, limited to what the data can check
- **Decision:** the one built-in guideline is the WHO healthy diet recommendations for adults: salt < 5 g a day, saturated fat < 10 % and total fat < 30 % of energy, fibre ≥ 25 g a day, fruit and vegetables ≥ 400 g a day (excluding starchy roots). No sugar flag, because food labels give total sugars and WHO limits free sugars; sugars are shown as a number. The guideline sets no kcal or macro targets; those are each person's own. Fruit and veg is the only food group at launch. Values are confirmed against the WHO sources when the data is built. This replaces averaging several guidelines (decision below).
- **Alternatives:** average reliable guidelines (the earlier decision); include a rule only if most of WHO, UK, Nordic and US guidelines have it, using the median; WHO as a base with other guidelines filling gaps; the strictest value per rule.
- **Why:** WHO is seen as less exposed to corporate lobbying than national guidelines. It's also global (no country to pick) and graded on systematic evidence reviews. Averaging turned out to be unworkable: the guidelines disagree sharply (the US 2025–2030 guidelines recommend 1.2–1.6 g/kg of protein and set no red-meat limit; the Nordic ones cap red meat at 350 g a week), and some rules measure different things (free vs added vs total sugars). WHO isn't immune to industry pressure (the US sugar industry campaigned against its 2003 diet and nutrition report), but its process has published conflict-of-interest rules.
- **Given up:** no fish or red-meat flags (WHO sets no amounts for them), no sugar flag, and fewer food groups than the earlier Eatwell-based flags in the author's current system. WHO's values are for adults, so children's flags aren't adjusted. Users can still edit their own limits.
- **Affects:** I2, I3, F7; supersedes the averaged-guideline decision below.

## 2026-12-19: Food groups stay separate from categories (superseded by [the two categories](#2026-12-29-fruit-and-vegetables-are-what-is-in-their-two-categories))
- **Decision:** food groups are nutrition's own tag, put on products or categories and flowing down the tree, not categories in the catalog.
- **Alternative:** a category per food group ("Fruit & veg") in the household's tree.
- **Why:** separation of concerns. The catalog must work without nutrition, and guideline-defined categories would sit in the user's own tree where renaming or moving them would break guideline rules.
- **Given up:** two similar-looking ideas (categories and food groups) for users to learn.
- **Affects:** I3, F7; closes I's PRD open question 2.

## 2026-12-19: Targets have a start date; past days use the targets of that day
- **Decision:** changing a target adds a new row valid from that day. Each saved day is judged against the targets in force that day, and records the guideline version in force.
- **Alternatives:** judge the past against today's targets; copy targets into every saved day.
- **Why:** raising a target in March shouldn't make February look like a failure, and trends (F13) need the targets that applied. Dated rows avoid copying targets into every day.
- **Given up:** finding a day's target is a lookup by date, and a mistyped target can't be fixed for the past by editing it (a new row only applies from its date).
- **Affects:** I1, F10, F13.

## 2026-12-19: Past days can be corrected, with frozen per-100 g values and weights only
- **Decision:** on a saved day, who ate an entry, how many grams, and which entries there were can be corrected. Each dish's saved nutrition per 100 g never changes; an entry added later uses the values of the moment it's added. Corrections never touch stock. Snapshots store each dish's per-100 g values and each person's grams. Everything in the plan, its snapshots and the guideline's food-group rules is a weight; there are no portion counts anywhere.
- **Alternatives:** past days read-only; corrections re-saved with today's recipes and stock.
- **Why:** the plan is the only record, so it must be fixable (Sam skipped Tuesday's dinner), but re-saving with today's data would bring back the recalculated past rejected earlier. Weights only keeps one unit through the whole plan and history.
- **Given up:** a past day can mix values from two moments (original dishes and ones added later). "5 a day" style guideline rules become gram amounts (400 g of fruit and veg), which may read less familiarly.
- **Affects:** F7, F10, F10a, I2.

## 2026-12-19: One built-in guideline, averaged from reliable guidelines (superseded: WHO's, above)
- **Decision:** instead of a guideline per country (UK Eatwell, USDA MyPlate, …), the app has one built-in guideline made by averaging reliable dietary guidelines. Per-person goals and flags are filled from it and stay editable.
- **Alternatives:** launch with UK Eatwell and add country presets (the earlier plan); let each person pick a preset.
- **Why:** there's no need for different guidelines in different countries.
- **Given up:** the built-in guideline won't match any one official guideline exactly, so a user can't say they follow "Eatwell" or "MyPlate" as published. Averaging guidelines that group foods differently needs care (open question in I).
- **Affects:** A4, F7, I2, I3.

## 2026-12-19: Past days are saved as they were, never recalculated
- **Decision:** when a day ends, its plan entries' nutrition (values, ranges and the averages used for portions) is saved as a snapshot. Later changes to recipes, products, categories or stock never change it. Today and future days stay live.
- **Alternatives:** recalculate history whenever a recipe or food is edited (the earlier plan); freeze ranges but still recalculate on edits; let everything follow today's stock.
- **Why:** changing past values could get too complicated, and stock-based ranges would make history shift every time the household shops.
- **Given up:** fixing a mistake (a wrong nutrient value, a mis-weighed finished weight) doesn't correct past days; only today onwards.
- **Affects:** E4, F10.

## 2026-12-19: Automatic portions balance on the average of the products in stock
- **Decision:** when a meal's nutrition is a range, automatic portions use each category ingredient at the plain average of its products in stock, per nutrient (or of the products the range falls back to, B5a). Each product counts once, however much of it is in stock.
- **Alternatives:** the middle of the min–max range; the cautious end per target (the maximum against kcal limits, the minimum against protein goals); an average weighted by the amount in stock.
- **Why:** it is the safest bet. Assume users pick a product from what's in stock at random, so the average of those products is the best single guess. The middle of the range was considered first, but one outlier pulls it away from what most of the stock is like (chocolates at 510, 520 and 600 kcal: middle 555, average 543). Users who track nutrients carefully will make their recipes specific, and then there is no range. The full range is still shown in totals and target checks (F6, F6a), so the uncertainty isn't hidden.
- **Given up:** on a day with wide ranges, portions can end up over or under target. A plain average ignores how much of each product is in stock. Weighting by amount was rejected because it would overcomplicate the rule for little gain.
- **Affects:** F3.

## By 2026-12-19: No portion limits
- **Decision:** automatic portions have no upper or lower limit.
- **Alternative:** cap portions at a sensible size.
- **Why:** a day with one planned meal really does need a huge portion to meet targets, and showing that is the honest answer.
- **Given up:** portions can look absurd on days that aren't fully planned.
- **Affects:** F3.
