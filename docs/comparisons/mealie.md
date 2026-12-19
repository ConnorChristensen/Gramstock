# Mealie

Open source, self-hosted recipe manager and meal planner with a REST API. Recipes come from a URL import or manual entry; meal plans; shopping lists organised by supermarket sections ([project README](https://github.com/mealie-recipes/mealie)). No stock tracking found in its documentation. Nutrition is recorded per recipe as fields (*unverified detail: check current docs*).

## Choose Mealie if
- Your main job is a **recipe collection** you import from websites and cook from, with a nice reading and cooking view.
- You want a **meal plan and shopping list** shared by the household and don't need to know what's in the pantry.
- You want a mature, actively developed project with an API and an active community.
- You're happy with servings.

## Choose Gramstock if
- **You want to know what you have.** Mealie has no package stock, dates or "cookable now"; shopping lists are built from recipes without subtracting what's at home. Gramstock subtracts stock from the plan's needs (G2).
- **Nutrition must follow the ingredients.** In Mealie nutrition is a per-recipe field; Gramstock computes it from the foods in the recipe, per 100 g of the finished dish, through sub-recipes (E4–E6).
- **Each person needs their own portion and targets** for the same meal (F, I).
- **One recipe feeds another by weight** (E5), instead of recipes that only reference each other as links.

## What Gramstock gives up compared with Mealie
Web recipe import at launch (Mealie's core strength), a finished, widely deployed product, and calendar subscriptions and an API. Gramstock has no code yet.
