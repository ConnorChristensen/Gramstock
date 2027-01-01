# Tandoor

## pain points

* It does not know how to convert units by default. Required that I manually enter it in for every ingredient.
* If an ingredient was missing nutrition information, that ingredient was not included in the nutrition information for the dish at all, which is less accurate than even making a guess.
* An ingredient's nutrition was also left out when it had nutrition information but Tandoor couldn't work out how many grams were in the recipe, often only because the ingredient was in ml and its nutrition was per gram.
* If I wanted to include the output of one ingredient as an ingredient of another, it had to be measured in servings.

## What it is
Self-hosted recipe manager (Python/Django), source published under the AGPL with the Commons Clause added, which forbids selling it or hosting it for a fee ([LICENSE.md](https://github.com/TandoorRecipes/recipes/blob/develop/LICENSE.md), checked 2026-12-20), with a meal plan, shopping lists, web recipe import, a foods and units model, and some nutrition support (including Open Food Facts lookup in recent versions, *per third-party description; verify*).

## Choose Tandoor if
- You mostly **collect and cook recipes**: web import, sharing, a large cookbook, books and keywords. Gramstock has no web import at launch (E9 is later).
- You want a mature, widely used project with an API and many integrations.
- You don't need stock tracking tied to the same foods, or you pair it with a separate pantry app.
- You think in servings and don't mind that.

## Choose Gramstock if
- **Units should convert without you entering each one.** Gramstock holds one measure per food (g or ml) with density pre-filled from public food databases, so you don't enter conversions per ingredient (B).
- **Missing nutrition must be visible, not silently dropped.** Tandoor leaves an ingredient without nutrition out of the dish total, which understates it. Gramstock calculates each nutrient on its own and shows one it can't complete as **a range that holds the true value, naming the ingredients that lack it**, never as zero or silently omitted (E6). An ingredient in ml whose nutrition is per gram, with no density known, still counts: its nutrition becomes a range assuming 1 g/ml ± 15 % (a margin the household can change), marked as assumed (B8a). Missing data is also listed as a gap (B11).
- **One recipe should feed another by weight.** In Tandoor, using a recipe as an ingredient is measured in servings. In Gramstock every recipe has a weighed finished weight, so "400 g of tomato sauce" works to any depth, and nutrition flows up each level (E).
- **Stock and recipes should share the list.** "Cookable now" and the shopping shortfall come from stock that sits on the same foods (D, G).
- **Plan portions per person.** Gramstock plans grams for each person against their own targets (F, I).

## What Gramstock gives up compared with Tandoor
Web recipe import at launch, a mature cookbook feature set, a public API, and years of community. Gramstock has no code yet.
