# web/docs/

How the screens of the reference web app look and behave, and why. The [PRD](../../docs/prd.md) and the feature PRDs say **what** a person can do; **the designs** in [design/](design/) show **where on screen they do it, in what order, with which controls and in which words**. Read them before building or changing a screen: a screen that differs from its design is a bug or a design change, as anywhere else ([contributing](../../docs/contributing/README.md)).

The screens themselves live in the modules' `ui/` packages (ERD section 10, rule 6); `web/` only mounts them. The designs cover all of them in one place, because a person meets them as one app, not as modules.

## The designs
The product owner draws the screens in Claude Design ([decision](../../docs/decisions/product.md#2026-12-23-screens-are-designed-in-claude-design-and-kept-as-pictures-in-webdocsdesign)). **Every design is settled:** build what it shows, and ask before going beyond it or changing it.

- **[design/](design/)** holds a PNG of each design, committed, in one folder for desktop designs and one for phone designs. A file's name is the design's title.
- **The source** is the owner's Claude Design project "Gramstock" (artifact `84164a18-19cb-4842-a7c7-18c3f8eaa931`), which only the owner can open. Its `project/*.dc.html` files are the same designs as HTML; `project/canvas.json` gives each file's title, so `Main.dc.html` is "Stock, by smallest category (default)". Updating the pictures leaves a copy of them in `design/html/`, which git ignores: the text and the markup are quicker to read exactly than a picture. They are never committed; the PNGs are the record.
- **Changing a design** is done by the owner in Claude Design. When they say so, Claude redraws the pictures that changed, following [design/README.md](design/README.md). An agent proposes changes; it doesn't edit the designs unless asked.

| Folder | What it shows |
|---|---|
| [Desktop](design/Desktop/) | The main layout at 1280 px: Home (also with nothing planned), Stock (by category, top categories, all products, one product, changing an amount or a date, adding a package), the side bar collapsed to icons, Scan, adding an unknown barcode and the kitchen screen, Recipes (also cookable now), Recipe (nutrition on and off), its editor with an error and a stale form, a recipe with no cooking (page and editor), choosing how to start a new recipe, importing one with AI (AI import 1 to 4, and a link that can't be opened), pasting and converting a recipe (Import 1 to 6), an ingredient's food and stock in a panel (also a food counted in whole items), Cook mode (also with timers running), logging a meal (a recipe just cooked, one cooked with other foods, one with no cooking, from a template, and a meal with no recipe, empty and filled in), the week planner (nutrition on and off, one person, adding an entry, adding a meal eaten out, a planned meal and one whose portions can't be worked out), the recipe's nutrition card in full, the shopping list and putting shopping away, the food list and food form (a product from an unknown barcode, a product you already have, a category with the picker open, two categories with different densities, nutrition empty, a value to check, no shelf life found, shelf life values of its own, a category with its foods' range, with default nutrition and with no values, nutrition that comes from the category, and categories whose nutrition conflicts), shelf lives (the list with its editor, none yet, and deleting one that products use), delete, certificate setup, first run, sign-in, joining by invitation and settings (household and personal). States on Stock: loading, empty, failed, not live, a pantry-only install, right to left and dark. Template recipes: the page (nutrition on and off), the editor, a new template while a group is added and adding a template to the plan |
| [Phone](design/Phone/) | The same jobs at 360 px: Home, the More sheet, Stock and its details as a modal (also changing an amount or a date), Scan (and the camera failing), Recipe and its editor (also with no cooking), choosing how to start a new recipe, importing one with AI, pasting and converting a recipe, the ingredient and stock panels (also a food counted in whole items), Recipes (also cookable now), Cook mode (also with timers running), Plan a day at a time, a planned meal and one whose portions can't be worked out, logging a meal (cooked with other foods, no cooking, from a template, and not planned), Shopping in a shop, shelf lives (the list, its editor as a modal, and deleting one that products use). Template recipes: the page, the editor, a new template while a group is added and adding a template to the plan |

### Reading a design
- **The words are the wording.** Titles, hints, buttons and notices in a design are the English messages to use.
- **The household is made up.** "Maple Street", Alex, Sam, the brands and every amount, date and nutrient value are sample data to show the layout, not facts about any food.
- **One state per picture.** Where a design shows one example (one error, one stale form), the same treatment applies to every case like it.
- **A screen with no design** isn't designed yet: propose one to the owner before building it.

### When a design and the requirements disagree
The PRDs decide what Gramstock does; the designs decide how it looks. A design that shows something no requirement describes, or that contradicts one, is a question for the owner before it is built. The answer changes the PRD or the design, and is recorded in [decisions/](../../docs/decisions/README.md). Known disagreements:

2. **Undo** on each line of the scan log and after a stock action has no requirement; D15's history is a later one. The Undo on the last hour's list is required (D16).
3. **Targets in settings** are energy, protein, carbs and fat; I1 also has limits and two minima. They have no design ([24](#nutrition-without-a-design)).
4. **The density margin** shows 10 % in settings; B8a's default is 15 %. The setting isn't built.
5. **The last hour's list** is a screen of its own ("kitchen screen") in the designs, with a "Scan with this device" button; D16 puts it on the scan screen. The list's lines and words still apply. The Scan design's header button reads "Mobile scan", and no requirement says what it opens.
6. **The recipe editor** has no place for "to taste" (E1c), tags, times or an image (E1). Its units are g, ml, tsp, tbsp and "portions"; the first build offers only the food's own, g or ml ([decision](../../docs/decisions/recipes.md#2026-12-24-an-ingredient-is-typed-in-its-foods-own-unit-for-now)), and nothing is typed in "portions" (B7). It puts an ingredient's amount before its food; the food comes first ([decision](../../docs/decisions/recipes.md#2026-12-24-an-ingredients-food-is-typed-before-its-amount)). Its Cooked / No cooking switch isn't built: "no cooking" (E3) is a tick under Finished weight ([decision](../../docs/decisions/recipes.md#2026-12-24-no-cooking-is-a-tick-under-the-finished-weight)).
7. **The recipe list** filters by "Cookable now" only; E8 also has missing 1, missing 2, slot and tag, which aren't built. Beside it are the filters by type, as drawn; a recipe without a type, which the designs don't show, says "No type" and is only in "All types" ([decision](../../docs/decisions/recipes.md#2026-12-28-a-recipe-and-a-template-have-one-type-chosen-when-saved)).
8. **Log a meal** is built. A name needs the planner ([decision](../../docs/decisions/recipes.md#2026-12-29-a-meal-logged-by-name-has-a-recipe-of-its-own)). It goes back to the recipe or the plan, and saving goes to the plan's day when the meal is on it, else to the recipe. The design has no place for these, built without one:
    - the question about food past its date (D7a), a page of its own before this one, and the warning (E8a) above the foods;
    - "Save as the recipe's finished weight" (E2), under "How much was made" ([decision](../../docs/decisions/recipes.md#2026-12-24-a-cook-can-save-the-finished-weight-with-a-tick)), and "Plates weighed" (F11), under "Who ate";
    - without the planner, one "Eaten now" box in place of the day, the meal and "Who ate".

    A template's design has its groups and says "about 6 eggs", which isn't built (B7). A food picked there has its amount typed, and a group filled in starts at one person's amount. It draws one food to a group, so a second vegetable is added under "Anything else?".

    Saved container weights (E2) and the hint to weigh a dish once (E3) are not shown anywhere.
9. **Undoing a cook and deleting a recipe** have no design ([decision](../../docs/decisions/recipes.md#2026-12-24-undoing-a-cook-and-deleting-a-recipe-get-simple-controls-without-a-design)).
10. **Recipes with no cooking** are designed in portions: "Makes 1 portion", nutrition per portion, and portions made and eaten. Gramstock has none: 1x to 6x is a multiplier of the amounts (E7), nutrition is per 100 g (E4), and what was made and eaten is in grams (F3, F8).
11. **Pasted recipes:** the import screens show converting (E9b), which is later, so it isn't built ([decision](../../docs/decisions/recipes.md#2026-12-26-pasting-converts-nothing-at-first)). Left out: suggested weights and their counts (Import 1 to 3), °C and cm in steps, and Auto-convert (Import 3). Built: pasting (Import 1) and the page of an unconverted recipe (Import 2), which lists each line as pasted with its food where the design has a food and an amount, and has Edit and Convert, which opens the Convert page (40). A converted recipe's "Show original amounts" (Import 5) puts each pasted line under its ingredient. The "AI helpers" card in the household settings has no design (K). The editor shades what still lacks a food or an amount, and shows a step's original only where its text has changed. The paste screen's preview is under its boxes, where the design puts it beside them on a wide screen ([decision](../../docs/decisions/recipes.md#2026-12-26-the-paste-screen-previews-the-recipe)). An unconverted recipe's stock in the list is "–", not "Missing 2". Where the designs' words promise converting, the built ones say only what is done. For E9b the screens also disagree with the requirements: they show no weight and "can't check yet" for a food without a density, where 1 g/ml is assumed (B8a), and Start cooking with weights missing, where it waits (40). The food form's line about categories that disagree on density also says there is no suggested weight. The owner is updating these designs.
12. **The density on the food form** is built where the designs have it, in the rarely needed fold, but its words say what it does so far, counting g and ml together, not suggesting weights for cups and spoons (E9b). The designs' "Counted in whole items", with the average weight of one (B7), isn't built.
13. **The recipe page's "Amount / in stock"** has no place for what a short sub-recipe is missing, which goes under its name ([decision](../../docs/decisions/recipes.md#2026-12-24-a-short-sub-recipe-says-whether-the-rest-can-be-made)), or for "not stocked", which stands where the amount in stock would. It shows a short optional ingredient in red; the built one doesn't, as it stops nothing. Nor has it the error for stock that can't be counted (E8), which is built above the recipe, with a link to the food's form.
14. **The panels of an ingredient and of stock** have "Open in Stock", which isn't built, and a Food tab in the stock view, where a link to the food's page is built.
15. **"Sold loose"** on the food form says it hides barcodes; a loose product may have them (B4), with no amount, and the built label and hint say so.
16. **Dates:** the designs have no warning about food past its date (E8a) and no question whether to use it (D7a). Both are built without one: a bordered note above the ingredients, and a page of its own before cook mode or Log a meal.
17. **Members** in household settings has only "Invite someone"; a person without a login (A5) gets a button of their own beside it ([decision](../../docs/decisions/product.md#2026-12-24-a-person-without-a-login-is-added-from-the-members-card)).
18. **The household's name and time zone** have no place in settings. They get a "Household" card above Members ([decision](../../docs/decisions/product.md#2026-12-24-the-households-name-and-time-zone-have-a-card-in-household-settings)).
19. **The plan's add panel** has Recipe and Leftovers only. A third choice, Food, and a fourth, Skip (F2a), are built, "Make about" is a multiplier of the recipe with its yield in grams where the design has a box of grams, and a meal isn't moved ([decisions](../../docs/decisions/nutrition-and-planning.md)). Its hint under "Make about" speaks of the shopping list, which isn't built, so the built one says what the number is. Each batch under Leftovers also shows the grams still free (F5). Its error "Type a weight in grams, from 1 to 5,000." sets a limit no requirement has (F3), so the built one asks for an amount above 0.
20. **A planned meal opened** is designed with a link to its recipe and who eats it: cooking, eating, undoing and removing it there aren't shown. Nor is adding to the plan from a recipe's page (which asks for the day and meal), the first day of the week, or setting a person's usual portion. Each is built as a plain panel, field or card ([decision](../../docs/decisions/nutrition-and-planning.md#2026-12-24-choices-made-while-building-the-plan-not-yet-confirmed)).
21. **The template editor** says grams everywhere and "about 1 egg", where an amount is in each food's own unit ([decision](../../docs/decisions/recipes.md#2026-12-24-a-templates-amounts-are-in-each-foods-own-unit)), so a row's box names its own unit and the column reads "Amount each" unless every row is in grams; nothing is counted in whole items (B7). Its hint on amounts is built as holding for people with nutrition on, and its name hint speaks of logging a meal, which isn't built. Not drawn and built: "Delete template", the notice that someone else saved, and what a row says of a food deleted or moved since.
22. **Adding a template to the plan** writes "use by" for every date, where the built one says "Date" ([decision](../../docs/decisions/nutrition-and-planning.md#2026-12-24-choices-made-while-building-a-meal-from-a-template-not-yet-confirmed-its-last-choice-on-dates-is-superseded-by-the-leftovers-category)).
23. **A template's page** differs in what it lists, its dates, its order and some words, and explains a multiplier that isn't a number ([decision](../../docs/decisions/recipes.md#2026-12-25-what-a-templates-page-says-about-the-house)). With none of the food of a one-food part, its row still says what is needed beside "0 g", where the design's source says "None in stock" ([decision](../../docs/decisions/recipes.md#2026-12-27-a-part-of-one-food-is-shaded-as-a-heading)). Scaled amounts are rounded as on a recipe's page.
43. **An unused invite link** in Members shows its address and "Copy link". A link is shown only when it is made; afterwards its row offers a new link or withdrawing it ([decision](../../docs/decisions/product.md#2026-12-31-an-invitation-link-is-shown-only-once)).
44. **"Anything you'll remember."** under a new password says nothing of the minimum of 8 characters (A1), so the hint names it.
45. **Signing in has controls no design shows,** built without one: inviting someone already in the household without a login and a new-password link, both in a person's menu, the page a new-password link opens, and the page of a link that no longer works (A1, A2), and the "Scanner address" card in the household settings, which only an organiser sees (D17). The person at the foot of the side bar opens a menu with "Sign out".
37. **Home** has "Log a meal", "Open the week plan" and "See all in stock" in the designs. They only repeat the navigation, so they aren't built ([decision](../../docs/decisions/product.md#2026-12-30-a-screen-has-no-links-that-only-repeat-the-navigation)).
46. **A nutrient some food has no value for** reads "Unknown" on the designs' recipe and template cards; E6 gives a range. The rows show it, and a fold "Foods without a value", built without a design, says what each could add. The week's figures name the foods under the energy bar and in "How exact is this?".

### Drawn ahead of the requirements
No requirement describes these, and none is built:

33. **Eating out:** a third kind of entry on the plan, with a name and who eats out. It uses nothing from the kitchen, and that day is shown as "Not tracked" and left out of the week's numbers.
34. **A side bar that collapses** to icons.

### Importing: not built yet
38. **Importing with AI** ([K7](../../docs/features/k-ai-helpers/prd.md#k7-import-a-recipe-with-ai)): the designs' recipe page says an AI recipe's nutrition is unknown until it is cooked; it is estimated (E3), as any converted recipe's.
42. **Timers from AI:** the filled-in form (AI import 3) has a timer. AI reads none (K7).
39. **"Cancel" and "Recipes"** on the empty form and the paste screen go to the recipe list, not back to the choice of how to start.
40. **The Convert page** (Import 4, [E9c](../../docs/features/e-recipes-and-nutrition/prd.md#e9c-convert-a-recipe-as-it-is-measured-out)). The design lets cooking start with weights missing, where Start cooking waits. Its pictures show a pasted recipe with suggested weights (E9b), which a pasted recipe doesn't have, and none shows an AI recipe. Left out: "an exact conversion" and how a suggestion was worked out, as an AI amount isn't either; and "You have no food called …" under the food box, which the box's own list says. Where the design's words don't hold, the built ones say what happens: the density question doesn't claim the food's density "suggested" AI's amount, and "Density changes to … when you start cooking" stands for "Density updated to …", as nothing is saved before Start cooking.

### Nutrition without a design
24. **Searching USDA's list** is designed on a category's form. A loose product's form (B4) uses the same search, which no design shows there. What the designs don't show: the lines while it searches and when the list can't be used, and that the names are in English.

### Where a nutrition design disagrees with the requirements
The requirement wins:

35. **Conflicting default nutrition** (B5b): the designs' source compares every category above a food, however far. Only the nearest ones with a value are compared, as for every inherited setting (B6). The pictures show two at the same distance, where both rules agree.
36. **The shopping list** shows "1 box" on a line of free text, which has no amount ([G4](../../docs/features/g-shopping/prd.md#g4-add-anything)), and has no way to give an amount, change or remove a line or clear ticked ones; those are built plainly ([decision](../../docs/decisions/stock.md#2026-12-30-choices-made-while-building-the-shopping-list-not-yet-confirmed)). "Fill the list" and "Put away" aren't built.

25. **Automatic portions of a template** show 503 g; they are rounded to 10 g (F3).
26. **A recipe with no cooking** shows nutrition per portion; it is per 100 g (E4, and 10 above).
27. **The phone's planned-meal designs** show an older week behind the panel. The plan behind it is "Plan, one day at a time".
28. **Settings' "Food data"** says what USDA is used for in a sentence of its own.
29. **Where a recipe's range comes from** lists each generic ingredient's own figures; it also says how much each adds to the recipe's range (E1a).
30. **Scan** designs show a date entry for scanned packages. One that needs nothing typed is added at once, with no entry ([decision](../../docs/decisions/stock.md#2026-12-27-a-scan-in-that-needs-nothing-typed-is-added-at-once)).

### Where the food form's designs disagree with the requirements
The requirement wins:

31. **Shelf life values from the barcode:** a new product's form says "Values were found for this product". No source has them, so nothing is filled in ([C5](../../docs/features/c-expiry-defaults/prd.md#c5-no-built-in-values)). The line says where the suggested shelf life is from instead ([C2a](../../docs/features/c-expiry-defaults/prd.md#c2a-a-new-products-shelf-life-is-suggested)), and "Food form, shelf life values that match nothing yet" only shows what a product's own values look like.
32. **Estimated dates** (C11): the designs have no "estimated" mark, also not beside the date worked out on "Put away ticked", and no notice in the editor or the settings ([agreed layout](patterns.md#estimated-dates)).

### Built on the nutrition cards without a design
- A recipe that can't be calculated (in a loop, unconverted or without ingredients) has a card that says why in the place of the figures (E6).
- A recipe's card has tabs "Per 100 g" and "Whole recipe" above its figures (E4); the design shows per 100 g only.
- A template's line under "Where the range comes from" is named by its part, and its subtitle says when a part's range covers foods that aren't in stock.

### A part without a maximum, on a template's page
The editor's design has it; the page's designs don't. The page says "choose at least 2", or "any number, optional" with no minimum either, in the place of "choose 1 to 3".

### Skipping a meal and meal shares, built without a design
- **Settings** (F3a): "How you spread your day", a card under the targets with a percentage box per meal slot and their total.
- **The add panel** (F2a): "Skip", with who skips. It is offered from a slot's "+", not from "Add to plan".
- **The plan:** a quiet "Skipped" line in the slot, naming who when it isn't everyone, which opens a panel with "Undo skip".
- **A planned meal:** someone unticked has "Skips, eats something else". When that leaves nobody eating it, the button reads "Remove and skip".
- **The week's breakdown** (F6a): how many skipped meals aren't counted, and "your target for the planned meals" in place of the daily figure.

### Limits in settings, built without a design
A fold "Limits, from the WHO guideline" in the "Nutrition and targets" card, under "How close counts", closed by default: a box each for salt, saturated fat, total fat, fibre, fruit and vegetables and sugars (I1). The two fats are in "% of energy". A box that differs from the guideline offers "Back to 5 g"; sugars starts empty.

### Special categories, built without a design
The form of the Fruit or the Vegetable category (B20) has a "Special category" notice above the name: it can be renamed but not deleted, what being in it means, and for Vegetable that potatoes and other starchy roots don't belong. It has no "Delete food" button. The food list says "Special category" under its name.

### Flags, built without a design
- **The week's breakdown** (F7), a panel without a design ([decision](../../docs/decisions/nutrition-and-planning.md#2026-12-26-the-weeks-breakdown-is-a-panel)): "WHO guideline, for adults", a row per limit with what the week averages a day and "Met", "Over", "Under", "Could go either way" or "Not checked", naming the food without a value. Under it, the plain grams of fibre, sugars, saturated fat and salt that no row shows. The accuracy notes (F11) are in "How exact is this?". A day has no such detail: its badges are all it shows, on purpose ([decision](../../docs/decisions/nutrition-and-planning.md#2026-12-26-a-day-shows-rough-marks-the-week-shows-the-numbers)).
- **Under the week:** "2 WHO guidelines not met", only when one isn't.

### Correcting a past day and weighed plates, built without a design
- **A planned meal of a past day** (F10a) has "Correct this meal". Its amounts become boxes to type in, none automatic, with "Who ate" for "Who eats", "Stock doesn’t change." above Save, and the same ways to skip. "Remove from the plan" asks first. A corrected meal has no mark.
- **"+" on a past day** opens the add panel with the same line, without templates or "Make about". A past day's skip opens to be undone.
- **Weighed plates** (F11): a tick "Plates weighed" under "Who ate" when logging a meal, off by default. "How exact is this?" then says whether none, some or all of the week's plates were.

### Small nutrition gaps, built without a design
- A grey badge names its food: "Data missing: Pesto", or "Pesto and 2 more". Only the nutrients that lack a value are grey, not all four.
- A food that lacks several values has one chip: "Protein and 3 more unknown".
- A nutrient without a target has no badge. With no targets at all, a day shows nothing and the week shows plain numbers.
- A past day without saved nutrition says "No saved nutrition for this day" where its badges would be, under a person's name when others have it saved. A saved day looks like any other.
- A recipe whose finished weight isn't measured says "Per 100 g, from an estimated finished weight."

**Left out until what it needs is built,** and not shown greyed: on the food list the Products and Categories filters beside its search box, and without nutrition all four, since All would then stand alone (what the search finds or Data gaps lists, a flat list, has no design either); on the plan "Add missing to shopping"; on the recipe screens "Add missing to shopping", "about 1 egg" (B7) on a template's page, and the name and time in "Sam saved this recipe at 14:52", as a recipe doesn't record who saved it. Reasons: [what the first recipes build leaves out](../../docs/decisions/recipes.md#2026-12-24-what-the-first-recipes-build-leaves-out).

## Other files
| File | What it covers |
|---|---|
| [principles.md](principles.md) | The rules every screen follows, and how to settle the next UI question |
| [inspiration.md](inspiration.md) | What the screens take from Grocy and Tandoor, what they leave, and why |
| [navigation.md](navigation.md) | The app shell: the screens, their addresses, the side bar and the phone's bottom bar |
| [patterns.md](patterns.md) | Controls shared between screens: pickers that create in place, amounts, printed dates, refusals, notices, confirmations, empty and loading states |

These files carry status marks for their rules: **Settled** (decided by the user: build as written), **Built, not reviewed** (in the code, not confirmed: don't build more on it without asking) and **Proposed** (ask before building). Where one of them and a design disagree, the design wins and the file is corrected.

## Keeping these docs true
- **A rule shared by several screens goes in [principles.md](principles.md) or [patterns.md](patterns.md)**, not repeated per screen.
- **Requirements stay in the feature PRDs.** A UI idea that changes what a person can do is a PRD change first.
- **Reasons for UI decisions go in [docs/decisions/](../../docs/decisions/README.md)** like any other decision.
- The writing rules are the project's ([docs.md](../../docs/contributing/docs.md)): plain, British English, no em dashes, under about 300 lines a file.
