# Gramstock: product requirements

> **Status: iterating.** It covers only the product: who it's for, what it must do, and what it won't do.
> The modules and data model are in [erd.md](erd.md). Out of scope for both: the tech stack, and migrating the author's own Grocy/Tandoor data.
> Decisions that involved a tradeoff, and why, are in [decisions/](decisions/README.md). Git history records what changed.

## 1. Problem
Households who want to know what food they have, what to cook, and whether they're eating well currently need several apps:
- a pantry or stock tracker (Grocy, Pantry Raider, EverShelf)
- a recipe and plan app (Tandoor, Mealie, CookTrace)
- a nutrition tracker (MyFitnessPal, Cronometer, SparkyFitness)

Each keeps its own list of foods. So:
- **The same food is entered several times**, and the apps don't know about each other. "What can I cook with what I have" and "is this week balanced" need manual linking or simply don't work.
- **Self-hosters glue apps together**. The author did exactly that with Grocy, Tandoor and a custom service, and it costs ongoing mapping and sync work.
- **Stock and nutrition use different units.** Pantry apps count packs, recipes count servings, and nutrition is per 100 g. So "do I have enough for this" and "how much did I actually eat" can't be answered.
- **Dates are tedious.** Every package needs a date. In the author's Grocy, only 44 of 331 products had a default shelf life, so 4 of every 5 purchases had a date typed in from the package; fresh food without a printed date needs a default someone has to look up.
- **Nutrition apps are built for one person.** Meal planners and pantry apps are built for the household. None plans one shared meal with different portions for different people.

A prior-art check (2026-12-19) found no app, self-hosted or hosted, that covers stock, recipes, planning, shopping and per-person nutrition around **one shared food list**. The appendix has the details.

## 2. Users
Gramstock is for one household, on its own instance. The people in it are described as four [personas](personas/README.md), and every requirement names the personas it serves:
- **[Organiser](personas/generic/organiser.md):** sets the household up, keeps the food list, plans the week and shops.
- **[Member](personas/generic/member.md):** a partner, housemate or older child who scans food in and out and checks what's for dinner.
- **[Nutrition tracker](personas/generic/nutrition-tracker.md):** anyone with calorie or macro goals who turns nutrition on for themselves.
- **[Host](personas/generic/host.md):** installs and runs the instance for the household.

Two kinds of household use it: **everyday** (less waste, easier planning) and **nutrition-focused** (calorie/macro goals). The core works without nutrition. Nutrition features are switched on per person.

## 3. Goals and success criteria
1. **One app for every daily food job.** *Measure:* the author's household stops using Grocy and Tandoor; test households don't run a second food app alongside it.
2. **Enter a food once.** *Measure:* zero mapping or linking steps; each food is created once and used by stock, recipes, plan, shopping and nutrition.
3. **Fast to start.** *Measure:* a new household goes from sign-up to the first products scanned and the first week planned in under 30 minutes, **types no best-before defaults by hand** for common foods, and enters a printed date in a few taps.
4. **Stock close enough to trust, without weighing ingredients.** *Measure:* in a 10-food spot check, the shown amount is within one package of reality at least 9 times; every package that has been scanned out is exactly right.
5. **Plan a week in minutes.** *Measure:* a week planned and the shopping list ready in under 15 minutes.
6. **Each person sees whether their week is balanced** (when nutrition is on): their planned portions in grams, a rough mark per day, and the week's figures vs their own targets.
7. **Usable anywhere.** *Measure:* it launches in two languages (English and Dutch); a household in any country sees its own language (where translated), number and date formats, week start and date-label wording, and no screen shows untranslated or cut-off text in the pseudo-locale and right-to-left tests.
8. **Easy to self-host.** *Measure:* a self-hoster installs and opens it in under 10 minutes.

## 4. Product principles
- **One food list, flexibly connected.** Everything (stock, recipes, plan, shopping, nutrition) refers to the same list of foods.
  - The list holds **products** (a specific brand and size, with barcodes; or a loose product like bananas) and **categories**, collections the household defines ("Milk chocolate", "Dark chocolate", "Chocolate"). **Food** means either.
  - A category collects products, other categories, or both, to any depth, and any food can belong to **several** categories. Dark chocolate can sit under both "Chocolate" and "Baking", and that's fine.
  - There is no fixed parent/child pair as in Grocy. Recipes and shopping can refer to any level, from "Brand X 70% 100 g" up to "Chocolate".
- **Products are exact, categories are ranges.** Every product has exact nutrients. A category shows each nutrient as a **min–max range** across its products the household has in stock ("Chocolate: 510–600 kcal/100 g"). Using a category instead of a product is always allowed: the range shows the uncertainty honestly and is still useful. The app never asks which product to use; the user decides how specific to make a recipe and how closely to follow it.
- **Worldwide from day one.** Every screen and message can be translated, and numbers, dates, the week, energy units and food labels follow the person's language and the household's country. Built in from the start, because adding it later means touching every screen. Measuring stays metric everywhere.
- **Metric: everything is grams or millilitres.** Stock, recipes, nutrition (per 100 g / 100 ml) and the plan all use the same unit per food. Count units (1 egg, 1 can) are just names for a fixed weight. Density, pre-filled from food databases, converts ml to g where needed.
- **No servings; recipes have a finished weight.** "Serves 4" hides how much people actually eat. Each recipe has a **finished weight**, weighed once by the household, so nutrition is per 100 g of the finished dish. Portions are grams per person ("Alex 450 g, Sam 300 g"). Because a recipe's output is measured in grams, **one recipe's output is an ingredient for another**, to any depth, and a recipe can combine the outputs of many recipes (a lasagne from tomato sauce, béchamel and fresh pasta, where the sauce itself uses a stock recipe).
- **Accuracy is the user's choice.** Weighing plates gives exact nutrition; eyeballing them gives an estimate. The app says which is which and never nags.
- **Balance is judged over the week, not the day.** A day shows only roughly how it compares with a person's targets; the numbers are on the week. Nobody should have to perfect each meal ([decision](decisions/nutrition-and-planning.md#2026-12-26-a-day-shows-rough-marks-the-week-shows-the-numbers)).
- **Stock is estimated, packages are facts.** Cooking subtracts amounts automatically, so the total is a running estimate. Scanning a package out is the truth: that package is gone, whatever amount was left on it. This removes drift from untracked use. For critical ingredients, users keep a sealed spare.
- **Two storage states per package: frozen or not, and sealed or opened.** No locations to manage. Freezing extends a package's date; opening shortens it.
- **Good defaults over data entry.** A value set once on a category covers everything inside it, and the household can set it closer to a food where that differs.
- **The plan is the record.** What was planned, with each person's portions, is the history. There is no separate food diary.
- **Deterministic core, optional AI.** Every feature works the same way every time without AI. AI helpers are optional, off by default, and **only suggest**: they never change stock, plans or recipes without the user confirming. AI adds to the app; it isn't what the app is built on. **The data is still kept so that AI can help with it:** errors, data gaps and suggestions are codes, typed values and IDs that lead back to the food, package or recipe, not sentences to interpret (J11, K5).
- **A desktop-first web app, a phone app later.** The web app is designed for a desktop browser first, and every job still works in a phone browser; the jobs done with a phone in hand (scanning, the shopping list, today's meals) work one-handed. Installable as a web app at launch. A native app comes later: it is how most households are expected to use Gramstock on a phone, and it lets households without technical knowledge connect a phone without trusting a certificate (J10, [decision](decisions/product.md#2026-12-22-the-web-app-is-designed-for-a-desktop-browser-first-and-still-works-on-a-phone)).
- **Nutrition is optional.** Everyday households never see a calorie unless they turn it on.
- **Your data is yours.** Users enter or confirm the data. The app pre-fills from Open Food Facts and USDA FoodData Central, but never makes up products, categories, recipes or nutrient values. Export everything at any time.
- **Small and calm.** Few settings, good defaults, advanced options tucked away.
- **Nothing behind a hidden step.** Everything about a food is set on the screen that creates it, not on a second screen that only exists after saving. What a product gets from its categories, such as its dates, is shown on that screen with the way to change it. Every field and setting says in one line what it changes. There are no generic custom fields or custom entities whose purpose the user has to guess (B16, B17).
- **Live.** A change shows on every open screen in the household within a few seconds, without reloading: a package scanned in on one phone appears on the stock list open on another (J8).
- **Don't make the household pay for a mismatch it doesn't control.** When a source and the food list disagree in form, such as a label per 100 g for a food kept in ml, the app keeps the source's figures, converts them when shown and says how sure it is, rather than leaving a box empty to be typed again (B3, B8a).
- **Strict, and loud about errors.** When something is ambiguous or inconsistent, the app refuses it and says exactly why, rather than guessing or quietly working around it. When in doubt, start with fewer features and stricter rules, and widen them when real use shows the need: it's easier to add than to take away.

## 5. Requirements
Each lettered section has its own folder in [`features/`](features/), with its requirements in `prd.md`. Requirement numbers (A1, E1a, …) stay the same, so cross-references between features still work. Priority in each: **M** = must have at launch, **L** = later. A later requirement is re-checked with the product owner before it's built ([contributing](contributing/docs.md#requirements)).

| Section | What it covers |
|---|---|
| [A. Accounts and households](features/a-accounts-and-households/prd.md) | Logging in, the household and its members, one household per instance |
| [B. The food list](features/b-foods/prd.md) | Products and categories, nesting and multiple membership, nutrition, inherited settings, keep-stocked |
| [C. Expiry defaults and dates](features/c-expiry-defaults/prd.md) | Best before vs use by, named shelf lives that products pick |
| [D. Stock](features/d-stock/prd.md) | Scanning in and out, packages, opened/frozen, automatic deductions, drift, leftovers |
| [E. Recipes and nutrition](features/e-recipes-and-nutrition/prd.md) | Ingredients at any level, finished weight, nutrition per 100 g, nested recipes, cookable now |
| [F. Week planner](features/f-week-planner/prd.md) | Meal slots, gram portions per person, leftovers, totals vs targets, cooking, history |
| [G. Shopping](features/g-shopping/prd.md) | Shared list, shortfalls from the plan, keep-stocked foods, putting shopping away |
| [H. Today](features/h-today/prd.md) | Home screen: today's meals and portions, expiry, cook now, scan |
| [I. Targets and guidelines](features/i-targets-and-guidelines/prd.md) | Per-person targets, the built-in guideline, food groups |
| [J. Onboarding, hosting and trust](features/j-onboarding-and-hosting/prd.md) | First run, install and upgrades, export/import, live updates, metric only |
| [K. AI helpers](features/k-ai-helpers/prd.md) | Optional, suggestion-only AI features |
| [L. Languages and regions](features/l-languages-and-regions/prd.md) | Translations, locale formats, week start, kJ/kcal, date-label wording, comparable nutrition labels across countries, search in any script |

## 6. Key journeys
Alex and Sam are the [named personas](personas/README.md#named-personas) of the same name; the "partner" in journey 1 is [Robin](personas/named/robin.md).

1. **New household:** sign up → name the household → confirm language and country (taken from the phone) → invite partner → "track nutrition?" (you yes, partner no) → scan five products from the fridge, putting each in a category and typing its date → type in a favourite recipe → plan tonight.
2. **Unpacking groceries:** Scan → unpacking mode → beep, beep, beep; each package lands sealed, with its size and a default date; frozen peas go straight to frozen; unknown products ask "which categories does it belong in, what size?" once → done.
3. **Sunday planning:** Plan → add meals → choose who eats → gram portions balance for nutrition members → the week is flagged as low in fibre → swap a side on Tuesday → Shopping → "add missing from plan" lists "chicken breast: need 400 g more (1 pack)" and "olive oil: below its minimum".
4. **First time cooking a recipe:** the chili is planned as Alex 450 g + Sam 300 g + 750 g for Tuesday's lunches, so a 1.5 kg batch based on the estimated weight → "cooked" → confirm the deductions → a one-time hint: "weigh it once for accurate nutrition" → put the pot on the scale, pick "big pot", and it reads 1,620 g → saved on the recipe → portions and leftovers adjust → 870 g goes into stock as "Chili (cooked)", use by in 4 days.
5. **Cooking it again next month:** "cooked" → confirm deductions → done. No weighing; the saved finished weight is used.
6. **Recipes inside recipes:** a lasagne uses 400 g of tomato sauce, 300 g of béchamel and 250 g of fresh pasta, each its own weighed recipe, and the sauce uses 200 g of homemade vegetable stock. Nutrition flows up through every level. Cooking uses the sauce leftovers in the freezer, and deducts the béchamel's and pasta's raw ingredients because there are none.
6a. **Generic ingredient:** a brownie recipe asks for 200 g of "Chocolate". In stock are a milk chocolate bar, a 70% dark and an 85% dark, so the recipe shows "395–420 kcal/100 g, 6–8 g protein: Chocolate could be any of 3 in stock". Alex's Thursday is marked on target for energy, and their week shows an average of "1,960–1,964 kcal" a day, just under the 2,000 target either way; automatic portions balance on the average of the three chocolates. When the brownie is cooked, the log asks which chocolate went in, since three would fit: answering takes it from that bar, and that batch and its leftovers have its exact figures, while the recipe keeps its range. Later Sam, who wants exact numbers, edits the recipe to "Brand X 70% 100 g", and from then on it shows a single value.
6b. **Building categories:** scan a Brand X 70% 100 g bar → put it in "Dark chocolate" → "Dark chocolate" sits in both "Chocolate" and "Baking" → pick the "Chocolate" shelf life, 12 months sealed, made once; the next bar put in "Dark chocolate" starts with it.
7. **Opening and freezing:** open a new jar of pesto → "opened" → date moves to 7 days. Freeze half the mince → "freeze" → date moves months out.
8. **Overdue vs expired:** yogurt past its best-before shows amber "overdue: check it"; chicken past its use-by shows red "expired: bin it".
9. **Drift fix:** the milk is finished, though the app thinks 300 ml is left (coffee splashes weren't recorded). Scan the carton out → that package is gone, and the total is right again.
10. **In the shop:** both phones show the same list; tick entries off; at home "put away checked entries" adds the packages to stock with default dates.

## 7. Out of scope (for now)
- A food diary kept apart from the plan: a meal that wasn't planned is logged into the plan instead (F15).
- Recipe import from web pages without AI (later, E9). Pasted text (E9a) and import with AI (K7) are there from the start.
- USB/Bluetooth barcode scanners and kiosk mode: the phone camera is the only scanner at launch.
- Storage locations beyond frozen / not frozen (no pantry, fridge or spice-drawer places, no moving packages on opening).
- Imperial units, in any country, except in a pasted recipe's steps (E9a) and an imported recipe's kept original (E9a, K7) (everything else regional is in L).
- Connected (Bluetooth/smart) kitchen scales; weighing is done on any kitchen scale and typed in.
- AI that acts without confirmation.
- Native mobile apps at launch. One will be needed later (J10), for households that can't trust the local certificate.
- Prices and budgets.
- Built-in shelf lives ([decision](decisions/stock.md#2026-12-28-there-is-no-built-in-shelf-life-table)): the household makes its own. Looking up typical values may come later (C12).
- Chores and non-food items (foil, cleaning products, toiletries, medicine). Households that track these in Grocy today stop tracking them.
- Custom fields and custom entities (like Grocy's userfields and userentities). A real need for extra data becomes a feature, or a new module (ERD section 10).
- Compatibility with Grocy/Tandoor APIs.
- Automatic whole-week meal generation (the shelved optimizer).
- Hosting Gramstock for other households, by the author or anyone else, and the payments and billing it would need. Reconsidered only after real households have used Gramstock and said what they think of it.
- Public recipe community.

## 8. Open questions
None about the product as a whole at the moment. What the law asks of an app that estimates food dates is [C's question](features/c-expiry-defaults/prd.md#open-questions), and has to be answered before Gramstock is sold or hosted for others. Questions about a single feature live in that feature's doc.

## Appendix: prior art (2026-12-19)
- **CookTrace** (AGPL, one maintainer): ingredients link to pantry items, nutrition labels, expiry, cook-from-stock, shopping. Against: per-user pantry, nutrition recomputed by hand, no sub-recipes, no per-person targets or portions, cooking doesn't deduct stock.
- **EverShelf:** pantry, 7-day planner, kcal-target profiles. One shared login, name matching, an LLM in many flows.
- **ha-larder:** strong stock tracking, sub-recipes, meal plan. Needs Home Assistant; no per-person targets.
- **myMeal:** planner, sub-recipe nutrition; its pantry lives in a separate app.
- **SparkyFitness / NutriTrace:** per-person nutrition tracking; no pantry or planner.
- **Mealie, KitchenOwl:** household recipes, plans and shopping; no stock or per-person nutrition.
- **Grocy:** amount-based stock with per-package dates, opened/frozen handling, overdue vs expired, and consume-from-recipe. This is the closest model for sections C–D, but defaults are typed by hand, stock and nutrition units are separate, and it has no per-person nutrition.
- Pantry Raider, netz-sg/pantry, macrokitchen, Dispensa, openCook: each covers part.
- **Hosted apps** found while choosing a name, not yet reviewed: Stokpot (pantry + barcode + planner), Commis (AI pantry/recipes), Pantry: Recipe Manager, PantryPal, EasyPantry, Samsung Food, Paprika, Eat This Much. **Review these in the next prior-art pass.**

### Data sources
- **Open Food Facts:** barcoded products (name, image, size, nutrition, categories). Gramstock uses the same words: products are barcoded, categories group them. Open Food Facts' categories are one shared, nested list (a category can have several parents); Gramstock's categories are the household's own, can be seeded from Open Food Facts' (D3), and carry nutrition ranges. Open Database License. Its [API terms](https://openfoodfacts.github.io/openfoodfacts-server/api/) (checked 2026-12-22): **15 product reads a minute per IP address** (10 searches), so lookups from one server are queued, retried with back-off on 429 and 503, and made once per barcode; a User-Agent of the form `AppName/Version (ContactEmail)`; a staging server for development (`world.openfoodfacts.net`); the database is ODbL, its contents DbCL, images CC BY-SA. Its data is entered by volunteers and not guaranteed: the plain `product_name` of one product read was an unrelated word while `product_name_en` was right, so a product is always confirmed by the household (D3).
- **USDA FoodData Central:** generic foods' nutrition (Foundation / SR Legacy). Public domain.
- **USDA FSIS FoodKeeper** ([data.gov](https://catalog.data.gov/dataset/fsis-foodkeeper-data)): shelf-life ranges for about 650 foods (pantry, fridge, freezer, after opening). CC0, metadata updated 2025. Not used, but a candidate for looking up typical values ([C12](features/c-expiry-defaults/prd.md#c12-look-up-typical-values)) ([decision](decisions/stock.md#2026-12-28-there-is-no-built-in-shelf-life-table)).
- No open UK/EU shelf-life dataset was found; university extension charts exist only as PDFs.
- **Languages and regions (L):** Open Food Facts has product names in many languages and language-neutral category codes (`en:yogurts`), so it suits households anywhere. USDA FoodData Central is English-only and US-based: their names need translating for display, and name search only works in English. US labels and USDA count fibre inside carbohydrate; EU, UK and Australian labels don't, so values are converted (L11). National food composition tables (e.g. NEVO, CIQUAL, McCance and Widdowson's, AFCD) are candidates for later regional sources (L15); their licences differ and must be checked one by one.

