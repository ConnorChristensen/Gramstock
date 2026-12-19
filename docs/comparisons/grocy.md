# grocy

## pain points

* saving the units in grams prevented me from quick consuming one package of an existing item. If grocy counted 800g of flour, there was no easy way for me to mark that I consumed the rest of a 500g bag of flour, and there would only be 500g left.
* making a parent product is a time consuming process and it is unclear of exactly how parent products should be used
* as the app is written in PHP, everything was server side loaded, and would not automatically update when the data changed (like me scanning in a new item)
* a product can only have one parent, and the only relationships that exist is parent/child relationships (no grandparent, great-grandparent, etc.)
* every product had a default due date, due date after opened, due date after freezing, and due date after thawing to 0, meaning the date needed to be manually entered. If I scan in a new item, and the item is a known canned good, it could realistically set the default value to be 2 years and let me change it if I would like.
* It was not clear when using the app for the first time that units could only be created on a product after the product had been created.
* Userfields and Userentities are unclear from the UI what purpose they serve.

## What it is
Open source (PHP), self-hosted "ERP for your kitchen": products, stock with per-package due dates, opened/frozen handling, recipes that consume stock, shopping lists, a meal plan, chores and batteries. Its stock model is the closest to Gramstock's, which is why [sections C and D](../features/d-stock/prd.md) borrow from it.

## Choose Grocy if
- You track **non-food** things too: chores, batteries, tasks, equipment. Gramstock is food only.
- You want **storage locations** (pantry, fridge, spice drawer) and "where is it" answers.
- You want **prices and purchase history**.
- You want a mature project with a large community, a plugin/API ecosystem, Home Assistant integrations and barcode-scanner hardware support.
- You count in packs or pieces and don't need nutrition connected to stock.

## Choose Gramstock if
- **Stock in grams and "I used the rest of the bag" must both work.** In Grocy, stock is one amount per product; finishing a 500 g bag out of 800 g leaves a wrong number. Gramstock keeps packages as facts (D8): scanning a package out removes that package, whatever was left on it.
- **Dates should not be typed.** Grocy defaults to 0 days for due date, after opening, after freezing and after thawing unless you fill them in per product. Gramstock pre-fills shelf lives from FoodKeeper-style data at the household's chosen caution (C), and a printed date takes a few taps.
- **Your food groupings are deeper than parent/child, and quick to make.** Grocy products have one parent and nothing above it, and setting up a parent takes time without making its purpose clear. Gramstock foods can sit in several categories to any depth (B2); categories are optional, created by typing a name wherever a food is chosen, and say what they're for (B16).
- **The UI should update when someone else changes data.** Grocy pages are rendered by the server and don't refresh when data changes elsewhere. In Gramstock every open screen updates within a few seconds of a change anywhere in the household, and saving over someone else's newer edit is refused rather than silently overwriting it (J8).
- **Setting up should not need hidden steps.** In Grocy, units can only be added to a product after it exists, and userfields and userentities don't say what they are for. Gramstock sets everything about a food on the screen that creates it (B17), has one measure per food (g or ml), built-in spoon measures, and pre-filled density (B1, B7a, B8), and has no custom fields or entities (PRD section 7).
- **Nutrition and per-person portions belong in the same app as stock.** Grocy has per-product nutrition fields but no per-person targets or portions.

## What Gramstock gives up compared with Grocy
Locations, chores, batteries, non-food products, prices, and Grocy's years of polish and integrations. Gramstock has no code yet.
