# Organiser

Part of the [personas](../README.md).

**Who:** the person who sets the household up and keeps it running. They create the household at first run, invite the others, build up the food list, enter recipes, plan the week and do most of the shopping. In the author's household the organiser is the author, who today runs Grocy, Tandoor and a custom service glued between them.

**Uses it on:** a phone for daily jobs (unpacking, planning, the shop); sometimes a laptop for typing in recipes.

## What they need
- **To enter a food once** and have stock, recipes, the plan, shopping and nutrition use it, with no mapping or sync between apps ([PRD section 1](../../prd.md#1-problem), goal 2).
- **Dates without typing them.** In the author's Grocy only 44 of 331 products had a default shelf life, so 4 of every 5 purchases needed a date typed in from the package. Defaults should come pre-filled, and a printed date should take a few taps ([C](../../features/c-expiry-defaults/prd.md)).
- **Fast unpacking:** scan a bag of shopping in one go, with sizes and dates filled in ([D2](../../features/d-stock/prd.md), journey 2).
- **A week planned and a shopping list ready in under 15 minutes** (goal 5), with what's short worked out from the plan and stock ([F](../../features/f-week-planner/prd.md), [G](../../features/g-shopping/prd.md)).
- **To know what can be cooked from what's in stock**, and what is close to its date, so less is wasted ([E8](../../features/e-recipes-and-nutrition/prd.md), [H2](../../features/h-today/prd.md)).
- **Settings that explain themselves.** Grocy's userfields and userentities didn't say what they were for; every field in Gramstock says in one line what it changes ([B16, B17](../../features/b-foods/prd.md)).

## What they don't need
- Storage locations: frozen or not is enough ([decision](../../decisions/stock.md)).
- Prices, budgets, chores or non-food items ([PRD section 7](../../prd.md#7-out-of-scope-for-now)).
- A food diary separate from the plan.
- To manage anyone else's household.

## Appears in
PRD journeys 1, 2, 3, 4, 5, 6, 6b, 7, 10.
