# F. Week planner (also the history)

Part of the [Gramstock product requirements](../../prd.md). Priority: **M** = must have at launch, **L** = later.

## Requirements

### F1. Week view
**M**

A week view with meal slots (configurable, default breakfast/lunch/dinner/snack); add a recipe, a product or a category (by g/ml or portion) to a slot; works on a phone.

### F2. Who eats
**M**

Choose who eats each meal.

### F3. Portions in grams per person
**M**

**Portions are grams per person** (rounded to a sensible step, e.g. 10 g). For members with nutrition on, **automatic portions** set the grams that balance their day toward targets, using the **average** for any meal whose nutrition is a range: each category ingredient counts at the plain average of its products in stock, per nutrient (or of the products the range falls back to, B5a); **no upper or lower limit**, so a day with one planned meal shows that one meal must be huge, which is the honest answer. Portions typed by hand stay locked. **A day isn't balanced for a person if any meal they eat has an unknown value** for one of their targets (kcal, protein, carbs or fat): the app says which meal and why, and the portions stay as they are until it's fixed or typed by hand. Members without nutrition get a default portion size they can edit.

### F4. The batch to cook
**M**

The batch to cook for a meal = the sum of its portions plus any amount planned as leftovers for later meals; ingredients scale to that (E7).

### F5. Planned from leftovers
**M**

A later meal can be **planned from leftovers** of an earlier batch ("Tuesday lunch: chili, from Monday's batch") without cooking again.

### F6. Totals against targets
**M**

Live day and week totals vs targets per person (nutrition-on members only), with each person's figures visible to the household (A4). When a meal has a generic ingredient, totals are shown as a **min–max range** ("1,820–1,950 kcal"). When a meal's value for a nutrient is unknown (E6), that nutrient's total shows **the known part as "at least"** ("fibre: at least 18 g, pesto unknown"), never treating unknown as zero.

### F6a. Targets against a range
**M**

If the whole range is on one side of a target, it is judged as normal. If the range straddles the target, the app says so ("could be over your 2,000 kcal") and shows which generic ingredients cause it. It doesn't suggest making them specific; that is the user's call (E1b).

### F7. Guideline flags
**M**

Guideline flags per person, from the built-in guideline (I2) (salt, saturated and total fat as a share of energy, fibre, grams of fruit and veg). **Unknown is not low:** with part of a nutrient unknown (F6), a limit is flagged only if the known part already exceeds it, and a minimum is met only if the known part already reaches it; otherwise the flag says "not checked" and names the foods missing the value.

### F8. Mark an entry cooked
**M**

Confirm the ingredient deductions (adjustable, e.g. "used 2 eggs, not 3"), which are taken from stock (D7). The batch weight is the recipe's finished weight scaled to what was cooked, with no weighing prompt. The meal's portions are served from it; **the remainder goes into stock as leftovers** (D12). For a single product or category entry, cooked just deducts it.

### F8a. Undo cooked
**M**

**Undo cooked**, while none of the packages the cook drew from has been removed and its leftovers are untouched; otherwise the app says why it can't. Undo puts the amounts back and the entry returns to planned.

### F9. Stock check across the week
**M**

Stock check across the week: which meals are covered by stock, in plan order, so earlier meals use the stock first.

### F10. Past weeks are history
**M**

Past weeks stay browsable as the household's history. **When a day ends, its entries' nutrition is saved as it was** (values, ranges and the averages used for portions) and is **never recalculated**, even if a recipe, product, category or the stock changes later. Today and future days stay live. Each day is judged against the targets the person had **on that day** (I1).

### F10a. Correcting a past day
**M**

Change who ate an entry and how many grams, or add or remove an entry. Existing entries keep their saved nutrition per 100 g; an added entry uses the values at the moment it's added. Corrections never touch stock.

### F11. Accuracy note
**M**

Each person's totals say what they rest on: plates eyeballed vs weighed, recipes with a weighed finished weight vs "estimated" weights, **generic ingredients** (categories rather than products) whose nutrition is a range, ingredients with an **assumed density** (B8a), and ingredients without an amount (E1c, e.g. "salt to taste") that aren't counted. Users know how far to trust the numbers.

### F12. Copy a week, reuse favourites
**L**

Copy a previous week; reuse favourite meals.

### F13. Trends
**L**

Trends over weeks from the plan history (e.g. average protein vs target, weeks meeting guideline goals).
