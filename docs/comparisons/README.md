# Comparisons

How Gramstock compares with the apps a household might use instead. This is a decision aid, not a sales page: each file says when the **other** app is the better choice, and says plainly what Gramstock does not do.

Facts about other apps come from their own documentation and listings, checked 2026-12-19 and summarised. Anything not confirmed is marked *unverified*. Apps change; check before relying on a detail. Gramstock itself is still a specification, so "Gramstock does X" means "the PRD requires X" (requirement numbers link to [features/](../features/)).

## What Gramstock is built around

Choose Gramstock only if several of these matter to you together. If one matters alone, a specialist app usually does that one job better.

1. **One food list for everything.** A food is entered once and used by stock, recipes, plan, shopping and nutrition. No mapping or linking.
2. **Everything in grams and millilitres.** Stock, recipes, plan and nutrition share one unit per food, so "do I have enough" and "how much did I eat" are answerable.
3. **Recipes have a finished weight, not servings.** One recipe's output can be an ingredient of another, to any depth.
4. **Per-person gram portions of one shared meal**, against each person's own targets.
5. **Foods nest flexibly.** A food can belong to several categories, to any depth. Categories show nutrient min-max ranges instead of guesses.
6. **Dates fill themselves.** Shelf lives are pre-filled for common foods; a printed date takes a few taps.
7. **Strict and loud.** Ambiguous input is refused with a reason, not guessed at.
8. **Self-hosted, one instance per household, translated from day one.**

## Feature matrix

✔ = does it as a core feature. ◐ = partly, or only with manual work. ✘ = no. ? = not verified. The table describes **what the app does today**; the Gramstock column describes **requirements at launch**.

| | Gramstock | [Grocy](grocy.md) | [Tandoor](tandoor.md) | [Mealie](mealie.md) | [KitchenOwl](kitchenowl.md) | [Cronometer](cronometer.md) | [MyFitnessPal](myfitnesspal.md) | [SparkyFitness](sparkyfitness.md) | [Paprika](paprika.md) | [Eat This Much](eat-this-much.md) |
|---|---|---|---|---|---|---|---|---|---|---|
| Stock with per-package dates | ✔ | ✔ | ◐ | ✘ | ◐ | ✘ | ✘ | ✘ | ◐ | ◐ |
| Recipes | ✔ | ◐ | ✔ | ✔ | ✔ | ◐ | ◐ | ◐ | ✔ | ✔ |
| Recipe output usable as an ingredient, by weight | ✔ | ✘ | ◐ (servings) | ? | ? | ✘ | ✘ | ? | ✘ | ✘ |
| Week planner | ✔ | ◐ | ✔ | ✔ | ✔ | ◐ (paid) | ◐ (paid) | ◐ | ✔ | ✔ |
| Leftovers planned into later meals | ✔ | ◐ | ✘ | ✘ | ✘ | ✘ | ✔ (paid) | ✘ | ✘ | ✔ (paid) |
| Shopping list from plan minus stock | ✔ | ◐ | ◐ | ◐ | ◐ | ✘ | ✘ | ✘ | ◐ | ◐ |
| Nutrition for every food | ✔ | ◐ | ◐ | ◐ | ✘ | ✔ | ✔ | ✔ | ✘ | ✔ |
| Per-person targets inside one shared household | ✔ | ✘ | ✘ | ✘ | ✘ | ✘ | ✘ | ◐ | ✘ | ◐ |
| Different gram portions of one meal per person | ✔ | ✘ | ✘ | ✘ | ✘ | ✘ | ✘ | ✘ | ✘ | ◐ |
| Multi-parent, any-depth food categories | ✔ | ✘ | ◐ | ✘ | ✘ | ✘ | ✘ | ✘ | ✘ | ✘ |
| Self-hostable | ✔ | ✔ | ✔ | ✔ | ✔ | ✘ | ✘ | ✔ | ✘ | ✘ |
| Open source | ✔ (MIT) | ✔ (MIT) | ◐ (AGPL + Commons Clause) | ✔ (AGPL) | ✔ (AGPL) | ✘ | ✘ | ◐ (non-commercial) | ✘ | ✘ |

**Licences** (checked 2026-12-20, from each repository's licence file): Tandoor adds the Commons Clause to the AGPL, which forbids selling the software or hosting it for a fee; SparkyFitness has its own licence that allows non-commercial use only. Both publish their source, but neither is open source in the usual (OSI) sense.

Those matrix cells are summaries and carry the caveats in each app's file. Where a cell is ◐ or ?, read the file.

**Leftovers** (checked 2026-12-20):
- **Eat This Much** (Premium): leftover patterns ("dinner covers the next two lunches") fill later meals automatically, and a recipe can be copied into later meals by hand ([help](https://help.eatthismuch.com/help/how-do-i-automate-leftovers)).
- **MyFitnessPal** (Premium+ Meal Planner, app only): the generated plan can include leftover nights ([MyFitnessPal blog](https://blog.myfitnesspal.com/myfitnesspal-meal-planner-what-to-know/)).
- **Grocy, partly:** a recipe can "produce" a product that is added to stock when the recipe is consumed, and that product can be planned like any other. There is no link back to the batch.
- **Tandoor, Mealie:** no leftovers. Mealie suggests a note entry ([issue #97](https://github.com/mealie-recipes/mealie/issues/97)); a community patch adds more. Tandoor's workaround is a separate plan entry per day ([discussion #3480](https://github.com/TandoorRecipes/recipes/discussions/3480)), which plans the ingredients again.
- **Cronometer:** none; its own blog suggests planning leftovers by hand with notes and repeat items ([blog](https://cronometer.com/blog/how-to-meal-plan-like-a-dietitian-in-5-simple-steps/)).
- **KitchenOwl, Paprika, SparkyFitness:** no leftovers feature found in their docs, listings or issue trackers.
- **Gramstock** differs from the apps that have it: leftovers are a package in stock, in grams, with a use-by date, the nutrition of the batch they came from, and freeze/thaw like any package. Later meals are planned from that batch and deduct from it (F4, F5, D12).

## Apps without their own file

Listed in the [PRD appendix](../prd.md#appendix-prior-art-2026-12-19): CookTrace, EverShelf, ha-larder, myMeal, Pantry Raider, macrokitchen, Dispensa and openCook, each covering part of the job. Short notes on the closest ones are in [other-apps.md](other-apps.md). Hosted apps found while choosing a name (Stokpot, Commis, Samsung Food and others) have **not been reviewed yet**.

## Where Gramstock is the wrong choice

Gramstock deliberately leaves these out, so pick another app if you need them (see [PRD section 7](../prd.md#7-out-of-scope-for-now)):

- Logging food you ate that wasn't planned (snacks, restaurant meals): use Cronometer, MyFitnessPal or SparkyFitness.
- Importing recipes from a web page at launch: use Mealie, Tandoor or Paprika.
- Exercise, weight, sleep or wearable tracking: SparkyFitness, Cronometer.
- Prices and budgets, non-food items (foil, cleaning products), imperial units, storage locations beyond frozen/not frozen, Bluetooth scanners.
- Native mobile apps at launch (one is planned for later, J10).
- Automatic whole-week meal generation to hit macros: Eat This Much.
- A mature, widely used project today. Gramstock has no code yet.
