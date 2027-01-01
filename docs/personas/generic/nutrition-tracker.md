# Nutrition tracker

Part of the [personas](../README.md).

**Who:** anyone in the household, [organiser](organiser.md) or [member](member.md), who has calorie or macro goals and turns nutrition on for themselves ([A4](../../features/a-accounts-and-households/prd.md)). Other people in the same household can leave it off; they eat the same meals in different portions.

**Uses it on:** a phone, mostly the Today screen and the week plan.

## What they need
- **Their own portion of a shared meal**, in grams, set so their day balances toward their targets ([F3](../../features/f-week-planner/prd.md)). Nutrition apps are built for one person and don't plan one meal with different portions for different people ([PRD section 1](../../prd.md#1-problem)).
- **A balanced week against their own targets,** with a rough mark per day to see which one to change ([F6](../../features/f-week-planner/prd.md), [I1](../../features/i-targets-and-guidelines/prd.md)), without keeping a food diary: the plan is the record.
- **Honest numbers.** A generic ingredient gives a range, a missing value widens it by the most it could be and never counts as zero, and the accuracy note says what the totals rest on ([E6](../../features/e-recipes-and-nutrition/prd.md), [F11](../../features/f-week-planner/prd.md)). A Tandoor pain point: an ingredient with known nutrition was dropped from a dish's total because its amount was in ml ([decision](../../decisions/foods.md)).
- **Accuracy at the level they choose.** Some weigh their plate and make every recipe ingredient a specific product, to get one exact value; others eyeball portions and accept a range. The app supports both and nags neither ([E1b](../../features/e-recipes-and-nutrition/prd.md), journey 6a).

## What they don't need
- Exact figures per day, which invite fine-tuning every meal ([F6](../../features/f-week-planner/prd.md)).
- A food diary beside the plan: a snack or meal that wasn't planned is logged into today's plan ([F15](../../features/f-week-planner/prd.md)).
- A diet chosen for them. The built-in WHO guideline fills only the limits the data can check; kcal and macro targets are their own ([I2](../../features/i-targets-and-guidelines/prd.md)).

## Appears in
PRD journeys 1 (turns nutrition on), 3, 4, 6a.
