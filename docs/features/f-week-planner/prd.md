# F. Week planner (also the history)

Part of the [Gramstock product requirements](../../prd.md). Priority: **M** = must have at launch, **L** = later, and [re-checked before building](../../contributing/docs.md#requirements). **For** names the [personas](../../personas/README.md) a requirement serves.

## Who it's for
The [organiser] plans the week and marks meals cooked. Each [nutrition tracker] gets their own portion, totals and flags; [members][member] without nutrition get a plain portion size. The plan is also the history.

## Requirements

### F1. Week view
**M** · For: [Organiser]

A week view with meal slots (configurable, default breakfast/lunch/dinner/snack); add a recipe, leftovers of a planned batch, or a food (a product or a category, by g or ml) to a slot; works on a phone. An entry is moved by removing it and adding it again.

### F2. Who eats
**M** · For: [Organiser]

Choose who eats each meal.

### F2a. Skip a meal
**M** · For: [Organiser], [Member], [Nutrition tracker]

A person can **skip** a meal slot on a day: **they eat it, but don't log it**, such as a takeaway, a restaurant or a meal at a friend's. Anyone who may plan meals says who skips, as who eats (F2), from today on, and can undo it. **Nobody both eats and skips in one slot:** a skip is refused for someone who has a portion there, and planning a meal for someone in a slot they skip ends the skip. A skip touches no stock, isn't in the stock check (F9) and is never marked cooked or eaten. The skipped meal takes its share (F3a) of all the day's targets, so the other meals keep their size and don't make up for it. Someone who won't eat at all doesn't skip: they leave the slot empty, and the other meals grow. The screens say the difference. Skipping works without nutrition ([decision](../../decisions/nutrition-and-planning.md#2026-12-28-each-person-spreads-their-day-over-the-meals-and-a-meal-can-be-skipped)).

### F3. Portions in grams per person
**M** · For: [Organiser], [Member], [Nutrition tracker]

**Portions are grams per person**, automatic ones rounded to 10 g. For members with nutrition on and an energy target, **automatic portions** set the grams that balance their day toward their targets for kcal, protein, carbs and fat, kcal first ([decision](../../decisions/nutrition-and-planning.md#2026-12-26-how-automatic-portions-are-worked-out-its-turning-down-shares-per-slot-is-superseded-by-meal-shares)), using the **average** for any meal whose nutrition is a range: each category ingredient counts at the plain average of its products in stock, per nutrient (or of the products the range falls back to, B5a); **no upper or lower limit**, so a day with one planned meal shows that one meal must be huge, which is the honest answer. Portions typed by hand stay locked, and so do those of a meal already cooked or eaten, of a single food, and of leftovers of a batch that is already cooked. **A food without a value (E6) doesn't count towards the balance, and may leave only a small gap:** the day is balanced on what is known, then checked at those grams. If the most that could be missing is more than the person's "on target" percentage (I1) of any of these targets, the day isn't balanced: the app says which meal and why, and the portions stay as last saved until it's fixed or typed by hand ([decision](../../decisions/nutrition-and-planning.md#2027-01-01-a-missing-value-counts-as-the-most-it-could-be)). Members without nutrition get their **usual portion**, which an organiser sets for each person (someone without a login can't set their own) and anyone planning can change per meal. No starting number is built in: while it is empty, the grams are typed. Everyone is ticked as eating until unticked. A person's meal shares (F3a) and skipped meals (F2a) count.

### F3a. Meal shares
**M** · For: [Nutrition tracker]

Each person can say **what share of their day each meal slot is**, such as 30 % for breakfast, lunch and dinner and 10 % for snacks. Their own only, in whole percentages, saved together and adding up to 100; emptying them all goes back to none. Only someone with nutrition on has them. Automatic portions follow them **closely, not exactly**: a meal may move by a few percent of the day to fit protein, carbs and fat. **A slot with nothing planned and not skipped holds nothing back:** the planned meals fill the whole day. With no shares set, portions are worked out without them, and a skipped meal counts as an equal part of the day (25 % with four slots). A meal in a slot with share 0 isn't sized. When the household removes a slot, its share is left out and the others are scaled up to 100; a meal still planned in it isn't sized, and a skip in it no longer counts. A new slot has 0 % until the person gives it a share, and settings says so.

### F4. The batch to cook
**M** · For: [Organiser]

The batch to cook for a meal = the sum of its portions, plus any extra planned to keep; ingredients scale to that (E7). Later meals eaten from it (F5) take from the extra first, and only what they need beyond it makes the batch bigger. On screen, "Make about" is how many times the recipe is made, with the grams that yields: it starts at once, and what this meal's portions don't use is the extra. It must cover this meal and those eaten from it. So only a recipe with a finished weight, measured or estimated (E3), can be picked. The recipe and the food are each picked from a list that typing narrows.

### F5. Planned from leftovers
**M** · For: [Organiser]

A later meal can be **planned from leftovers** of an earlier batch ("Tuesday lunch: chili, from Monday's batch") without cooking again. Each batch offered shows the grams of it still free: its extra, less what other meals already eat from it; once cooked, what was made less what was eaten then and what other meals take from it. A meal that others are eaten from can't be removed until they are.

### F6. Totals against targets
**M** · For: [Nutrition tracker]

Each person's plan against their targets (nutrition-on members only), for energy, protein, carbs and fat, live, and visible to everyone else who has nutrition on (A4). **A day shows rough marks and no nutrition numbers; the week shows the numbers** ([decision](../../decisions/nutrition-and-planning.md#2026-12-26-a-day-shows-rough-marks-the-week-shows-the-numbers)).

**Each day is marked against each target:** on target within 10 % of it, close within 20 %, off beyond that (each person can change both percentages, I1), with the direction (over or under), and "data missing" when adding the most that missing values could hold (E6) would change the mark, naming the food that lacks one. When a range (B5) leaves the mark open, the day shows that of the average. A minimum ("fibre, at least") is only missed from below, a limit only from above. **A skipped meal (F2a) lowers that day's targets by its share:** with 30 % skipped, 1,400 of 2,000 kcal is on target. What was eaten is never guessed, and with every meal skipped the day has no marks. **The week** shows the grams of protein, carbs and fat against the targets of the same days, the share of each beside the share the targets have, and the average energy per day. When a meal has a generic ingredient, these are a **min–max range** ("1,820–1,950 kcal"). The week's targets are those of its days, lowered for skipped meals, and it says how many skipped meals aren't counted. **Missing values widen the range** by the most they could hold (E6), and never leave a day out: the energy bar shows both ends, and the week names the foods without a value ([decision](../../decisions/nutrition-and-planning.md#2027-01-01-a-missing-value-counts-as-the-most-it-could-be)). Only a day on which nothing is planned for the person is left out ([decision](../../decisions/nutrition-and-planning.md#2026-12-26-when-a-day-is-on-target-close-or-off-its-incomplete-days-are-superseded-by-bounds-for-missing-values)).

**Each day's exact totals are kept all the same:** every nutrient's range, and the most that missing values could add to it, never treating unknown as zero. They are calculated live for today and later, come from the saved values for past days (F10), and are returned by the API; only the screens leave them out.

### F6a. Targets against a range
**M** · For: [Nutrition tracker]

If the whole range of the week is on one side of a target, it is judged as normal. If it straddles the target, the week says so ("could be over your 2,000 kcal a day") and shows which generic ingredients, and which foods without a value (E6), cause it. It doesn't suggest making them specific; that is the user's call (E1b). In a week with a skipped meal it says "your target for the planned meals" instead, as the figure isn't the daily target.

### F7. Guideline flags
**M** · For: [Nutrition tracker]

Guideline flags per person **for the week**, from the built-in guideline (I2) (salt, saturated and total fat as a share of energy, fibre, grams of fruit and veg). The average per day, over the days with a meal planned for the person, is compared with their daily limits and minima; a share of energy is that of the week's energy. A day with a skipped meal (F2a) is left out, and a note counts them: what was eaten is unknown. No day is flagged. A category holding foods in and out of a food group counts as a range, saved days included, so a flag can say it could go either way. Fibre, salt, sugars and saturated fat are shown with them. **Unknown is not low:** where values are missing (E6), a flag says "met" or "not met" only if the most they could add doesn't change the answer; otherwise it says "not checked" and names the foods. "Could go either way" is only for the ranges of categories.

### F8. Mark an entry cooked
**M** · For: [Organiser], [Member]

**Cooked** (on a recipe, at the end of cook mode, or on a planned meal) opens **Log a meal** (F15), the cook confirmation, filled in with the recipe, the batch and the planned meal. It says **what was used**, which is taken from stock (D7) when saved:
- each ingredient with its amount, scaled to the batch, and the product it comes from; both can be changed ("used 100 g of eggs, not 150 g"). The product is asked for only when a category ingredient has **more than one product in stock**; with one, it is filled in;
- a food **swapped** for another product or recipe, or **left out**;
- **anything else** that went in, such as a second cheese.

These change the nutrition of this batch and its leftovers (E4), **never the recipe**. Optional ingredients are deducted too, and one that isn't in stock is no shortfall (D11). Using more than stock has is a shortfall, never a refusal. Packages past their date are taken only if the person said yes (D7a).

The batch weight is the recipe's finished weight scaled to what was cooked: it is filled in and can be changed, and nobody has to weigh ([decision](../../decisions/recipes.md#2026-12-24-what-the-cook-confirmation-asks-before-the-planner-exists)). The meal's portions are served from it; **the remainder goes into stock as leftovers** (D12). The page asks **who ate**: grams for each person, filled in from the plan, which become the meal's portions; an empty box means they didn't eat. A meal of a later day can be cooked too, and stays on its day. A meal of leftovers or of a single food is marked **eaten** instead, which just takes its grams from stock, asking first if that relies on a package past its date (D7a). What stock doesn't have is a shortfall (D11). Leftovers can be marked eaten only once their batch is cooked.

### F8a. Undo cooked
**M** · For: [Organiser], [Member]

**Undo cooked**, while none of the packages the cook drew from has been removed and its leftovers are untouched; otherwise the app says why it can't. Undo puts the amounts back and the entry returns to planned. A meal of leftovers or a single food marked eaten is undone the same way.

### F9. Stock check across the week
**M** · For: [Organiser]

Stock check across the week: which meals are covered by stock, in plan order, so earlier meals use the stock first. It covers meals from today on that aren't cooked or eaten.

### F10. Past weeks are history
**M** · For: [Organiser], [Nutrition tracker]

Past weeks stay browsable as the household's history. A past meal can still be marked cooked or eaten, for one that was forgotten: who ate and how much is then updated, and its saved nutrition per 100 g stays; other changes to a past day are corrections (F10a). **When a day ends, its entries' nutrition is saved as it was** (every nutrient's exact values, ranges and the averages used for portions, though a day shows only marks, F6) and is **never recalculated**, even if a recipe, product, category or the stock changes later. Today and future days stay live. Meals count whether or not they were marked cooked: the plan is the record. Days are saved from the first day someone in the household has nutrition on, but none from before the day saving was first installed, with the grams of the people who have it on ([decision](../../decisions/nutrition-and-planning.md#2026-12-26-which-days-and-whose-grams-are-saved)). Each day is judged against the targets the person had **on that day** (I1), lowered by the share they skipped then, which is saved with the day so that a later change to their shares doesn't mark it again.

### F10a. Correcting a past day
**M** · For: [Organiser], [Nutrition tracker]

Change who ate an entry and how many grams, or add or remove an entry. Existing entries keep their saved nutrition per 100 g; an added entry uses the values at the moment it's added. Corrections never touch stock: a meal that was forgotten and should come out of stock is logged (F15).

### F11. Accuracy note
**M** · For: [Nutrition tracker]

Each person's week says what its totals rest on: plates eyeballed vs weighed, recipes with a weighed finished weight vs "estimated" weights, **generic ingredients** (categories rather than products) whose nutrition is a range, ingredients with an **assumed density** (B8a), foods **without a value** and the most they could add (E6), and ingredients without an amount (E1c, e.g. "salt to taste") that aren't counted. Users know how far to trust the numbers.

### F14. A meal from a template
**M** · For: [Organiser], [Nutrition tracker]

Adding a template (E12) to a meal fills each part with its allowed foods that are **in the house on that day**, soonest date first, after the meals planned before it have used their share (F9); a food that will be used up or past its date by then says so. A food past its date by that day is a **last resort**, marked as such, and whether to use it is asked before cooking (D7a) ([decision](../../decisions/nutrition-and-planning.md#2026-12-24-a-template-is-filled-with-food-past-its-date-only-as-a-last-resort)). A part takes up to its maximum of what is in the house (E12). One that has less than its minimum there takes foods that aren't, which go on the shopping list (G2), and only those short of the minimum do; a recipe whose ingredient is missing puts that ingredient there. A food is in the house for this meal when there is enough of it for everyone eating ([decision](../../decisions/nutrition-and-planning.md#2026-12-24-a-bowl-is-filled-with-foods-that-cover-everyone-eating-it)). Any food can be **swapped** for everyone, or left out as long as its part keeps its minimum; someone who wants a different bowl gets a meal of their own ([decision](../../decisions/nutrition-and-planning.md#2026-12-24-people-who-eat-different-bowls-have-separate-meals)); "Undo all swaps" goes back to the filled-in bowl. Each person's amounts start from the template's, in each food's own unit (E12), and are adjusted to their targets (F3): the bowl is the same for everyone, and each person gets more or less of it. Members without nutrition get the template's amounts. The meal becomes **its own recipe for that meal**, so later changes to the template don't touch it, and which is deleted with the meal ([decision](../../decisions/nutrition-and-planning.md#2026-12-24-a-bowl-belongs-to-its-meal)), and it is cooked like any planned recipe (F8). Its dish is named with its date and kept out of the food list and the pickers; its leftovers go into stock like any other's (D12) ([decision](../../decisions/recipes.md#2026-12-24-a-template-meals-dish-stays-out-of-the-food-list)).

### F15. Log a meal
**M** · For: [Organiser], [Member], [Nutrition tracker]

**Log a meal**, in the navigation, on Home and on a template's page, records something that was cooked or put together: one save cooks it (F8) and puts it on the plan, **today or on one of the six days before** ([decision](../../decisions/nutrition-and-planning.md#2026-12-29-a-meal-can-be-logged-for-the-six-days-before-today)). It asks:
- **what it was:** a recipe, a template (E12) or any name. A recipe fills in its foods. For any name the foods are added one by one, the amount made starts as their sum, and someone has to have eaten some. Such a meal is a recipe to nobody: it isn't listed or offered anywhere, and goes when the meal does;
- **which day and meal:** a day, today unless changed, and a meal slot. When that recipe is already planned that day, the planned meal is marked cooked instead of added again;
- **what was used** (F8), how much was made, **who ate** how much (F3) and the leftovers.

**A template asks what went in each of its groups**, showing the amount per person. **Nothing is chosen for the person:** this is what was eaten, not a suggestion. Only a group that can be just one food (one product of it in the house, or one food allowed at all) is filled in. Each group can take "something else" or be left out, whatever its counts, and more can be added as to any meal. The meal becomes **its own recipe for that meal**, as one planned from a template does (F14), and the template stays as it is ([decision](../../decisions/recipes.md#2026-12-29-logging-a-template-asks-what-went-in)). A bowl already on the plan is cooked from the plan (F8).

**Stock changes when it is saved, also for an earlier day;** a food that isn't in the house is taken from nothing and doesn't go on the shopping list. The meal counts on its own day: once logged it is part of the plan, so it counts in each person's totals (F6) and becomes history with the rest of that day (F10). **On a day already saved, the meal gets the values of the moment it is logged,** and the day's other meals keep theirs. Leftovers of an earlier day are dated from that day. Correcting a day from the plan (F10a) still leaves stock alone. If nobody ate any of it, the cook and its leftovers are saved and nothing new goes on the plan; a planned meal stays, marked cooked. Leftovers and single foods already in stock are logged by adding them on the plan (F5) and marking them eaten (F8).

### F12. Copy a week, reuse favourites
**L** (re-check before building) · For: [Organiser]

Copy a previous week; reuse favourite meals.

### F13. Trends
**L** (re-check before building) · For: [Nutrition tracker]

Trends over weeks from the plan history (e.g. average protein vs target, weeks meeting guideline goals).

[organiser]: ../../personas/generic/organiser.md
[member]: ../../personas/generic/member.md
[nutrition tracker]: ../../personas/generic/nutrition-tracker.md
[host]: ../../personas/generic/host.md
