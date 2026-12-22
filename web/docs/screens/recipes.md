# Recipes and cooking

**Status: Proposed.** Part of the [web docs](../README.md). Tandoor's recipe screens were not checked for this draft (its docs don't describe them, [inspiration](../inspiration.md#tandoor)); look at a running Tandoor before settling it.

**Serves:** E1, E1a, E1b, E1c, E2, E3, E4, E5, E5a, E6, E7, E8, F8, F8a, D7, D12. **Addresses:** `/recipes`, `/recipes/<id>`, `/recipes/new`, `/recipes/<id>/edit`. **Module:** recipes, with stock (cookable now, cooking) and nutrition (per 100 g) when installed.

## Who uses it, and when
The [organiser] types recipes in at a desk and cooks from them in the kitchen, the phone propped up with wet hands. A [nutrition tracker] reads the nutrition and how far to trust it.

## The recipe list
- **Search** and **filters**: Cookable now, Missing 1, Missing 2 (E8), and the tags (meal slot, main or side).
- **One row per recipe:** name, its image small, time, and, with stock installed, "Cookable now" or "Missing: chicken breast". With nutrition on: kcal per 100 g, as a range where it has one.
- **New recipe** as the floating button. Empty: "No recipes yet" with New recipe.

## The recipe view
Top to bottom, on a phone:
1. **Name, image, time, tags.**
2. **Make about [1,500] g** (E7): one box with the finished weight; changing it scales every amount below. There is no servings box (E1).
3. **Ingredients,** one line each: the amount (in the recipe's unit, with g or ml beside a spoon or a portion: "2 tbsp (30 ml)"), the food, and with stock "have 300 g of 500 g" (E8). A generic ingredient says so ("Chocolate, any"). A sub-recipe line links to its recipe and says "from leftovers" when stock has them (E5). Ingredients without an amount sit at the end ("salt, to taste").
4. **Steps,** numbered.
5. **Nutrition per 100 g** (nutrition on only, E4): each nutrient as a value or a range, with the generic ingredients behind a range and how much each adds (E1a), unknowns named (E6: "fibre: unknown, no value for Brand X pesto"), and what it leaves out (E1c). The finished weight says "weighed" or "estimated" (E2, E3).
6. **Cooked** as the floating button.

On a wide screen ingredients and steps sit side by side, so both are visible while cooking.

## The recipe editor
One screen, like the food form ([principle 2](../principles.md#2-nothing-behind-a-hidden-step)), with one Save:
- **Name, image, time, tags,** "no cooking" (E3), and the output's **categories** as a small [family tree](food-tree.md) with only the plus above (E5a), since the output is a food like any other.
- **Ingredients:** each line is an amount, a unit picker ([amounts](../patterns.md#amounts): g or ml, tsp, tbsp, the food's portions) and a [food picker](../patterns.md#choosing-a-food) that offers products, categories and recipes, and creates a food in place (B16). "No amount (to taste)" is a tick that empties the amount (E1c); a line with neither is refused on Save. A line that can't be calculated says why on the line ("2 onions: no weight for a piece of onion yet", B7, B11). Lines are reordered by dragging a handle and by Move up / Move down buttons for keyboards and screen readers.
- **Steps,** one box per step, added with "Add a step".
- **Finished weight** in the rarely-needed fold, with the containers (E2).
- A loop (E5) is refused on Save with the chain named.

## Cooking
**Cooked** (from the recipe, the plan or Today) opens one confirmation, on its own screen on a phone:
1. **How much was made,** the batch from the plan (F4) or the recipe's finished weight scaled, with no weighing prompt; the first time only, a hint "weigh it once for accurate nutrition" with a box for the weight and the container (journey 4).
2. **What comes out of stock** (D7, F8): each ingredient with the package it comes from ("Test Milk 1 L, opened: 300 ml"), editable ("used 2 eggs, not 3"). A category ingredient shows the products the app chose; nobody is asked which (E1b). A sub-recipe shows its leftovers used or its own ingredients, as a tree (E5). A shortfall says "check stock" (D11).
3. **What goes into stock** as leftovers (D12): the grams left after the planned portions, with their use-by date.
4. **Confirm cooked.** Undo stays on the meal while F8a allows it.

## Why
- **Grams, not servings,** so one recipe's output is another's ingredient by weight: the Tandoor pain point ([inspiration](../inspiration.md#tandoor)).
- **Gaps on the line,** not at the bottom, so the person fixes the ingredient that causes them.
- **One confirmation for cooking,** because deductions are estimates the cook knows better (D7).

## Open questions
1. **Steps with their own ingredients** (each step listing what it uses) or one ingredient list? One list is simpler to type; per-step is easier to cook from. E1 doesn't say.
2. **A cook mode** that keeps the screen on and shows one step at a time in large text? Useful with wet hands; one more view to keep in step.
3. **Is the cook confirmation a screen or a sheet over the recipe?** A sheet keeps the recipe visible; a screen has room for the sub-recipe tree.

[organiser]: ../../../docs/personas/generic/organiser.md
[nutrition tracker]: ../../../docs/personas/generic/nutrition-tracker.md
