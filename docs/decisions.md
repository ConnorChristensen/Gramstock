# Gramstock: decisions

Decisions that involved a tradeoff: what was chosen, the alternatives, what was given up, and why. Only decisions with a real tradeoff go here. Git history records what changed in the docs; this file records **why**.

Newest first. Each entry names the requirements it affects.

---

## 2026-12-20: Build from scratch on libraries; port Grocy's stock rules and openplate's USDA build
- **Decision:** the application and its architecture are written from scratch. They build on libraries (oRPC, Zod, Drizzle and the candidates in [reuse.md](reuse.md#libraries)) and port two pieces of logic: Grocy's stock rules (`services/StockService.php`) for C and D, and openplate's USDA FoodData Central build script (`build-fdc-dataset.ts`) for the generic-food data. No existing app is forked, and no starter template is used as the base.
- **Alternatives:** fork an MIT-licensed food app (Grocy, openplate, garde-manger, EverShelf, PantryButler); start from a generated monorepo template (Better-T-Stack); write everything, including the stock rules and data build, without porting.
- **Why:** decided by the user. No candidate matches the architecture (modules that meet only at contracts, a storage port per module, separable module folders: ERD sections 2, 3, 10) or the domain (grams everywhere, packages as facts, finished weights), so adapting one means rewriting most of it and removing behaviour Gramstock rules out (storage locations, units per product, guessed values). The two ported pieces are self-contained, already handle the edge cases Gramstock cares about (per-package stock and undo; nutrient IDs that differ between USDA datasets, missing values never 0), and are MIT. A template is laid out by app, not by module.
- **Given up:** the time a fork would save on screens, sign-in and plumbing that exists elsewhere; Grocy's rules must be translated from PHP and re-tested, and openplate's carbohydrate-basis guessing is left behind because it conflicts with L11.
- **Affects:** [reuse.md](reuse.md), C, D, B (food data sources), ERD sections 10 and 11.

## 2026-12-20: Reuse code under MIT-compatible licences; ported logic keeps its notice
- **Decision:** Gramstock may use and copy code under any licence compatible with MIT (MIT, BSD, ISC, Apache-2.0, 0BSD, CC0, public domain), and may port logic from such projects into TypeScript, for example from Grocy's PHP. Ported or copied code keeps its original copyright and licence notice in the receiving module's `LICENSE` file; Apache-2.0 code also carries its `NOTICE` text. Code under AGPL, GPL, non-commercial or Commons Clause licences is not copied or ported; its ideas and data models may be, credited in the docs. What has been checked is in [reuse.md](reuse.md).
- **Alternatives:** MIT-licensed code only; write everything from scratch.
- **Why:** decided by the user. These licences put no condition on Gramstock's MIT release beyond keeping notices, and porting logic that has been tested by real households (Grocy's stock rules) saves work and bugs. Ideas aren't covered by copyright, so learning from AGPL projects is fine as long as no code is copied.
- **Given up:** module `LICENSE` files collect third-party notices that must be kept up to date; Apache-2.0 adds a `NOTICE` obligation; contributors must check where a snippet came from before pasting it.
- **Affects:** [contributing/code.md](contributing/code.md#dependencies), [reuse.md](reuse.md), every module's `LICENSE`.

## 2026-12-19: A recipe line with no density assumes 1 g/ml ± 15 % (household setting), shown as a range
- **Decision:** when a recipe line crosses g and ml and the food has no density, the density is assumed to be 1 g/ml ± a margin: 15 % by default (0.85–1.15 g/ml), changeable per household from 0 % to 90 %. The line's nutrition counts as a min–max range marked "assumed density"; the middle (1 g/ml) is used where one number is needed (portions, deductions, cookable now, shopping). The food stays a data gap. Category ranges and stock totals still leave such products out.
- **Alternatives:** the earlier rule (no density: the recipe can't be calculated, every nutrient unknown); assume exactly 1 g/ml; a fixed margin built into the code.
- **Why a setting:** decided by the user. A household that cooks with syrups or measures flour by volume can widen the margin to cover them; one that wants tighter numbers can narrow it. Only the ends change: the middle stays 1 g/ml, so portions, deductions and shopping don't move with it. The cap of 90 % keeps the low end above 0 g/ml.
- **Why:** decided by the user, from a Tandoor pain point: an ingredient with known nutrition was dropped from the dish's total only because its amount was in ml and its nutrition per 100 g. Losing a whole recipe's nutrition over one missing density is worse than a labelled range. A range, unlike a bare 1 g/ml, shows the uncertainty and is marked as assumed, so it isn't the "quietly wrong" value the earlier density decision ruled out.
- **Given up:** at the default 15 %, the range can be wrong rather than just wide for foods far from water: honey and syrups (about 1.4 g/ml) and dry goods measured by volume, such as flour (about 0.5–0.6 g/ml), sugar or oats. These depend on the density lookup (B8) finding a value, on the data-gap list, or on the household widening the margin (which widens every assumed range, not just theirs). Middle values used for deductions and shopping can be off by as much as the food's real density differs from 1 g/ml. One more setting.
- **Affects:** B7a, B8, B8a, E6, F11, `catalog_household_settings`; partly supersedes "Densities are pre-filled from databases" below (recipe lines only).

## 2026-12-19: Every screen updates live; saving over a newer version is refused
- **Decision:** every open screen shows household changes within a few seconds, at launch (J8), not only the shopping list (G1). The host streams the household's short events to the UI, which refetches what it shows. An edit carries the `updated_at` it read and is refused with `changed_since_read` if the row changed since; one-tap actions (scan, tick, open, freeze) aren't checked.
- **Alternatives:** live only for the shopping list, with pull-to-refresh elsewhere; live updates as a later requirement; for edits, last write wins silently, or merging field by field.
- **Why:** a Grocy pain point: its server-rendered pages didn't update when the author scanned something in. The event tables already exist (section 12), so the cost is one stream in the host and refetching in the UI. Silently overwriting someone else's newer change is the kind of quiet data loss the strict-and-loud principle rules out; merging guesses.
- **Given up:** every module must publish an event for every visible change (checked in contract tests), every screen needs refetch handling, and two people editing the same thing means one of them redoes their edit.
- **Affects:** J8, G1, PRD principles, ERD rules 6.12–6.13 and section 12.

## 2026-12-19: A food is set up on one screen; categories are optional and made in place
- **Decision:** the screen that creates a food sets everything about it, across modules (B17). Categories are optional, and a new one is created by typing its name wherever a food is chosen, with a one-line note on what categories do (B16).
- **Alternatives:** Grocy's way: create the product, then add units and conversions on later screens; a separate category-management screen; requiring a category for every product.
- **Why:** Grocy pain points: units could only be added after a product existed, which wasn't clear on first use, and making a parent product took a long time with no clear sense of what it was for.
- **Given up:** a longer create screen (rare fields tucked away), and a create that writes to several modules without a workflow, relying on repeat-safe writes and the user retrying. Products without categories inherit no household settings (B6), so they rely on their own pre-filled values.
- **Affects:** B16, B17, D3.

## 2026-12-19: No custom fields or custom entities
- **Decision:** Gramstock has no generic user-defined fields or entities. Every field has a stated meaning and a feature that uses it.
- **Alternatives:** Grocy's userfields and userentities; a free-form key–value list per food.
- **Why:** a Grocy pain point: the UI didn't make clear what userfields and userentities were for. Data with no defined meaning can't drive stock, recipes or nutrition, and makes the app harder to learn. Extending Gramstock is done with a new module that points at foods by ID (ERD section 10).
- **Given up:** households can't record ad-hoc data (a store, a price, a note) without a code change.
- **Affects:** PRD principles and section 7.

## 2026-12-19: Phone camera only at launch
- **Decision:** scanning is done with the phone camera only. Bluetooth/USB scanners and a kitchen kiosk stay out of scope at launch.
- **Alternatives:** support a keyboard-style Bluetooth scanner on a shared kitchen tablet (the author's current plan for their household, so a partner can scan items out without an app).
- **Why:** decided by the user: phone only to start, fewer features first.
- **Given up:** members who won't use the app on their phone can't scan packages out, and scan-outs are what correct stock drift (D8). Expect more drift in households where only one person scans.
- **Affects:** D1, D8, PRD section 7.

## 2026-12-19: No storage locations
- **Decision:** packages are frozen or not, sealed or opened; there are no places such as pantry, fridge or spice drawer, and nothing moves on opening.
- **Alternatives:** Grocy's locations, with a default location per product and a move on opening.
- **Why:** decided by the user after seeing the data. The fridge-after-opening part, the one that affects dates, is already covered by opened shelf lives.
- **Given up:** "where is it" answers. The author's Grocy uses 7 locations, with 40 transfers in a month and 64 products that move on opening (28 to the spice drawer, 19 to the fridge).
- **Affects:** PRD principles and section 7; C, D.

## 2026-12-19: Non-food items stay out
- **Decision:** Gramstock tracks food only. The author's household stops tracking non-food items rather than keeping Grocy for them.
- **Alternatives:** products with no nutrition measured in pieces; a separate non-food module.
- **Why:** decided by the user. Everything in Gramstock is grams or millilitres with nutrition, shelf life and food groups; non-food items fit none of that and would bend the food list.
- **Given up:** foil, cleaning products, toiletries and medicine (in the author's Grocy today) aren't tracked anywhere; running out of them is noticed the old way.
- **Affects:** PRD goal 1 and section 7.

## 2026-12-19: A food's measure changes only while nothing uses it
- **Decision:** g ↔ ml can change only while no package, recipe line, plan entry, keep-stocked rule or shopping entry refers to the food, with nutrient values converted by density. Otherwise it's refused with the list of references.
- **Alternatives:** Grocy's way: allow it with a conversion and rescale every stored amount, including history.
- **Why:** amounts in the food's measure live in five modules, including frozen history (movements, snapshots). Rescaling them all is a large cross-module rewrite where a mistake corrupts history silently. Refusing is strict and simple, and a wrong measure is usually noticed while setting a food up.
- **Given up:** fixing a wrong measure on a food already in use means creating a new food (and, until merging exists, B12, re-pointing recipes by hand).
- **Affects:** B14, ERD workflows.

## 2026-12-19: Warn about likely duplicate foods when one is created
- **Decision:** creating a food with the same or a nearly identical name, or from the same Open Food Facts or USDA entry, shows the existing matches first. Merging foods stays later (B12).
- **Alternatives:** no check; merging at launch; refuse near-duplicates.
- **Why:** after only 45 recipes the author's Tandoor has "Butter", "Butter Salted", "unsalted butter" and "Butter Unsalted", plus "Cumin" and "Cumin ground"; glue flagged "Egg (Large)" and "Egg (Medium)". Preventing duplicates is cheap; merging touches every module. Refusing would block real differences (salted vs unsalted).
- **Given up:** an extra step when a new food really is different; combined foods ("Salt and pepper") aren't caught.
- **Affects:** B15, B12.

## 2026-12-19: Keep-stocked minimums can be a number of sealed packages
- **Decision:** a keep-stocked minimum is either an amount in g/ml or a number of sealed packages; "one sealed spare" is the case of one.
- **Alternatives:** amount or one sealed spare only (the earlier B9); any number of packages, opened or not.
- **Why:** 101 of the author's 331 Grocy products have a minimum, nearly all counted in packages ("2 units", "1 bottle"), and 23 of them only count sealed ones (Grocy's "treat opened as out of stock"). Households think "two cans in the cupboard", not "800 g". Counting only sealed packages keeps the rule exact even though opened amounts are estimates.
- **Given up:** for a category mixing package sizes, "two sealed packages" can be two small ones.
- **Affects:** B9, G3.

## 2026-12-19: A barcode can add several packages
- **Decision:** each barcode says how many packages one scan adds (default 1), so a multipack's outer barcode adds all of them.
- **Alternatives:** a separate product for the multipack; scanning each item inside.
- **Why:** Grocy stores an amount per barcode, and the author's data uses it (12 on three barcodes). A separate multipack product would split one food's stock in two; inner items often have no barcode of their own or aren't reachable without unpacking.
- **Given up:** one more field to set when a new barcode is a multipack; Open Food Facts doesn't say how many items a multipack holds, so the household confirms it once.
- **Affects:** B3, D1, D3.

## 2026-12-19: "Doesn't expire" is a date type; printed dates are quick to type
- **Decision:** foods can have the date type "doesn't expire", whose packages carry no date and never show in expiry lists. Typing a printed date takes digits only, and month-and-year means the end of that month.
- **Alternatives:** a far-future date (Grocy's 2999-12-31); making every package carry a date.
- **Why:** 54 of the author's 346 Grocy packages have no real expiry (spirits, salt, foil, dish soap), stored as 2999-12-31. A fake date is a silent workaround, against the strict principle. And the data showed the main date effort in Grocy was typing printed dates (4 of 5 purchases), not setting defaults, so the problem statement was corrected and entry speed made a requirement.
- **Given up:** a nullable package date that every expiry calculation must handle; a non-expiring food with a wrong date type gets no warnings.
- **Affects:** C1, C6, D1, D14, PRD problem and goal 3.

## 2026-12-19: Food-group tags are pre-filled and count before they're confirmed
- **Decision:** food-group tags are pre-filled from built-in rules (Open Food Facts categories, USDA food categories, name words), count straight away, and are marked unconfirmed until the household confirms or removes them. Flags say how many unconfirmed tags they rest on.
- **Alternatives:** households tag each food by hand (the earlier I3); pre-fill but count only confirmed tags.
- **Why:** in the author's glue service all 197 food-group guesses are still unconfirmed: people don't tag by hand. Counting only confirmed tags would leave the fruit-and-veg flag permanently "not checked". The user's rule is to pre-fill published data rather than ask for it.
- **Given up:** a wrong guess affects flags until someone notices it; the flag's note about unconfirmed tags is the safeguard. The match rules are one more data set to build and maintain.
- **Affects:** I3, F7, B11, L10.

## 2026-12-19: Each nutrient is calculated on its own; unknown is never zero
- **Decision:** a missing value for one nutrient makes only that nutrient unknown, naming the ingredients that lack it. Day totals show the known part as "at least". A guideline limit is flagged only if the known part already exceeds it, and a minimum is met only if the known part reaches it; otherwise "not checked". Automatic portions don't balance a day for a person when a meal they eat has an unknown value for one of their targets.
- **Alternatives:** a recipe can't be calculated at all if any value is missing (how E6 read before); treat missing values as zero; estimate them.
- **Why:** fibre isn't required on EU labels, so many Open Food Facts products lack it, and the author's Tandoor foods have only kcal and macros: blocking whole recipes on one missing value would leave most recipes without kcal. Treating unknown as zero makes the fibre flag cry wolf and hides salt. The author's glue service arrived at the same rule ("unknown is not low"). Balancing portions around a meal of unknown kcal would overfill the other meals, which the glue service also found.
- **Given up:** more states to show and test (known, at least, unknown), and some flags will say "not checked" until values are added.
- **Affects:** E6, F3, F6, F7, F10, F11, H1.

## 2026-12-19: Foods can be marked "not stocked"
- **Decision:** a food such as tap water or ice can be marked as never kept in stock. It counts as always available, is never deducted or bought, and can't be scanned in. It's a per-food mark, not inherited.
- **Alternatives:** treat water as optional in every recipe; keep a permanent fake package of water; Tandoor's "ignore shopping" flag, which hides a food from shopping but still treats it as stock.
- **Why:** without it every recipe with water shows "missing 1" and puts water on the shopping list. The author's glue service had to add exactly this (water, boiling water, ice as "staples"). Salt, oil and pepper are not in this group: they run out and belong in stock, kept stocked if needed.
- **Given up:** one more setting per food, and no inheritance, so each such food is marked once by hand.
- **Affects:** B9a, D, E8, G2.

## 2026-12-19: Ingredients can be "to taste", left out of nutrition
- **Decision:** an ingredient may have no amount if it's explicitly marked "to taste" (or "for frying", "for boiling"). It must be in stock for cookable now, but it's never deducted or put on the shopping list from the plan, and it's left out of nutrition, with the recipe and the day's accuracy notes naming it.
- **Alternatives:** require an amount on every ingredient (the earlier rule); estimate a typical amount; count it as an optional ingredient.
- **Why:** 31 of the author's 403 Tandoor ingredient lines (8%) have no amount, mostly salt, pepper, water and garnish. Requiring a number would make people invent one, which is worse than an honest gap. Making it an explicit mark keeps the strict rule: an amount left blank by mistake is still refused.
- **Given up:** day totals undercount what's "to taste", salt most of all, which matters for the WHO salt limit. The accuracy note says so rather than hiding it.
- **Affects:** E1c, E3, E8, F11, G2.

## 2026-12-19: Piece weights pre-filled; spoons built in; no cups
- **Decision:** named portions (1 large egg, 1 clove, 1 medium onion) are pre-filled from USDA FoodData Central's portion weights, like densities. Teaspoon (5 ml) and tablespoon (15 ml) are built-in measures for every food, converted through density. Cups, ounces and pinches aren't measures.
- **Alternatives:** households type each food's portions (the earlier B7); per-food spoon portions (Tandoor's food-specific conversions); accept cups and pinches as measures.
- **Why:** in the author's current system 26 of 45 recipes can't be calculated, mostly because 82 ingredient lines use spoons, cups or pieces with no gram weight. Typed-in portions didn't happen there, and the user's rule is not to rely on them for published data. Spoons are standard metric volumes, so one definition serves every food. Cups and ounces break the metric-only rule, and a pinch has no agreed size.
- **Given up:** recipes copied from US sources must be converted to grams or spoons when typed in. USDA's portion names are English and US-sized ("1 medium onion"), so they're translated for display and may not match local produce sizes until the household edits them.
- **Affects:** B7, B7a, B8, B11, E1.

## 2026-12-19: Worldwide from the start: languages and regions are must-haves
- **Decision:** translation, locale formats and regional differences are part of the launch (section L), not a later add-on. Translations (formerly J6, "later") are now L1, a must-have. Every contract carries codes instead of sentences, every string is a typed message, and CI runs the UI in a pseudo-locale and a right-to-left pseudo-locale.
- **Alternatives:** English only at launch with translations later (the earlier plan); translate screens but leave regional data (labels, week start, energy units) for later.
- **Why:** decided by the user: Gramstock is meant for people all over the world. Adding languages later means revisiting every screen, message and API error, and contracts that send English sentences would need breaking changes. Regional data matters as much as words: a carbohydrate value from a US label and one from an EU label mean different things.
- **Given up:** more work before launch on every screen (no inline text, message files for each module, extra test runs), and a dependency on a message-compiling tool.
- **Affects:** L (all), J1, J5, J6, A, B7, C3, F1, I1, the ERD overview (sections 1, 6, 11, 12, 13).

## 2026-12-19: Launch in English and Dutch
- **Decision:** the first release ships two complete languages, English and Dutch.
- **Alternatives:** English only, with the translation machinery built but unused; more languages at launch.
- **Why:** proposed while writing L and confirmed by the user. A second language proves the machinery in real use (untranslated strings, longer words, decimal commas, a Monday week). Dutch fits the author's household, which buys Dutch-labelled products.
- **Given up:** every string is written twice before launch.
- **Affects:** L1, goal 7.

## 2026-12-19: One stored meaning per nutrient, converted on the way in
- **Decision:** nutrient values are stored one way whatever the country: energy in kcal, salt (not sodium), carbohydrate **excluding** fibre. Source adapters convert US-style "total carbohydrate" by subtracting fibre, sodium to salt (× 2.5), kJ to kcal; a value that can't be converted (fibre unknown, per-serving values without a serving weight) is a data gap, never used as it is. kJ is a per-person display choice.
- **Alternatives:** store each value as the label gave it, with a basis flag, and convert when calculating; store both total and available carbohydrate.
- **Why:** mixing the two carbohydrate definitions silently makes recipe and day totals wrong by the fibre content, which is exactly the kind of quiet error the strict principle rules out. Converting once at the edge keeps every calculation, snapshot and module simple.
- **Given up:** products whose source gives total carbohydrate but no fibre have no carbohydrate value until someone adds fibre. The EU definition is the stored one, so US users see carbohydrate that differs from their labels by the fibre (the app says so).
- **Affects:** L11, B3, B4, B5, E4.

## 2026-12-19: Metric everywhere, also for international users
- **Decision:** going worldwide doesn't bring imperial units back: every country uses g, kg, ml and L.
- **Alternatives:** imperial display and entry for the US (and cups and ounces in recipes).
- **Why:** follows the earlier "metric only" choice (J5), which the user confirmed for worldwide use, US households included. Weights are the core of the app (stock, finished weights, portions), and one unit system keeps every calculation and contract simple.
- **Given up:** US households must weigh in grams and convert cup-based recipes, which will put some of them off.
- **Affects:** J5, L, PRD section 7.

## 2026-12-19: No hosted service at launch
- **Decision:** the author doesn't run a hosted service at launch. The design stays ready for one (many separated households per instance, admin controls), and the question is decided after the author's household and a few test households have used Gramstock.
- **Alternatives:** a hosted service at launch; a free, invite-only hosted trial without billing.
- **Why:** "fewer features first": all effort goes into the app itself, with no servers to run, no support duty and no billing. A hosted service would store other households' nutrition targets and eating records (and later body weight), which may count as health data under UK/EU GDPR, with stricter rules; that needs checking before offering hosting.
- **Given up:** no income at launch, and households that can't self-host can't use Gramstock yet.
- **Affects:** PRD sections 7 and 8; J.

## 2026-12-19: The built-in guideline is WHO's, limited to what the data can check
- **Decision:** the one built-in guideline is the WHO healthy diet recommendations for adults: salt < 5 g a day, saturated fat < 10 % and total fat < 30 % of energy, fibre ≥ 25 g a day, fruit and vegetables ≥ 400 g a day (excluding starchy roots). No sugar flag, because food labels give total sugars and WHO limits free sugars; sugars are shown as a number. The guideline sets no kcal or macro targets; those are each person's own. Fruit and veg is the only food group at launch. Values are confirmed against the WHO sources when the data is built. This replaces averaging several guidelines (decision below).
- **Alternatives:** average reliable guidelines (the earlier decision); include a rule only if most of WHO, UK, Nordic and US guidelines have it, using the median; WHO as a base with other guidelines filling gaps; the strictest value per rule.
- **Why:** decided by the user: WHO is seen as less exposed to corporate lobbying than national guidelines. It's also global (no country to pick) and graded on systematic evidence reviews. Averaging turned out to be unworkable: the guidelines disagree sharply (the US 2025–2030 guidelines recommend 1.2–1.6 g/kg of protein and set no red-meat limit; the Nordic ones cap red meat at 350 g a week), and some rules measure different things (free vs added vs total sugars). WHO isn't immune to industry pressure (the US sugar industry campaigned against its 2003 diet and nutrition report), but its process has published conflict-of-interest rules.
- **Given up:** no fish or red-meat flags (WHO sets no amounts for them), no sugar flag, and fewer food groups than the earlier Eatwell-based flags in the author's current system. WHO's values are for adults, so children's flags aren't adjusted. Users can still edit their own limits.
- **Affects:** I2, I3, F7; supersedes the averaged-guideline decision below.

## 2026-12-19: Food groups stay separate from categories
- **Decision:** food groups are nutrition's own tag, put on products or categories and flowing down the tree, not categories in the catalog.
- **Alternative:** a category per food group ("Fruit & veg") in the household's tree.
- **Why:** separation of concerns. The catalog must work without nutrition, and guideline-defined categories would sit in the user's own tree where renaming or moving them would break guideline rules.
- **Given up:** two similar-looking ideas (categories and food groups) for users to learn.
- **Affects:** I3, F7; closes I's PRD open question 2.

## 2026-12-19: Targets have a start date; past days use the targets of that day
- **Decision:** changing a target adds a new row valid from that day. Each saved day is judged against the targets in force that day, and records the guideline version in force.
- **Alternatives:** judge the past against today's targets; copy targets into every saved day.
- **Why:** raising a target in March shouldn't make February look like a failure, and trends (F13) need the targets that applied. Dated rows avoid copying targets into every day.
- **Given up:** finding a day's target is a lookup by date, and a mistyped target can't be fixed for the past by editing it (a new row only applies from its date).
- **Affects:** I1, F10, F13.

## 2026-12-19: Past days can be corrected, with frozen per-100 g values and weights only
- **Decision:** on a saved day, who ate an entry, how many grams, and which entries there were can be corrected. Each dish's saved nutrition per 100 g never changes; an entry added later uses the values of the moment it's added. Corrections never touch stock. Snapshots store each dish's per-100 g values and each person's grams. Everything in the plan, its snapshots and the guideline's food-group rules is a weight; there are no portion counts anywhere.
- **Alternatives:** past days read-only; corrections re-saved with today's recipes and stock.
- **Why:** the plan is the only record, so it must be fixable (Sam skipped Tuesday's dinner), but re-saving with today's data would bring back the recalculated past rejected earlier. Weights only, decided by the user, keeps one unit through the whole plan and history.
- **Given up:** a past day can mix values from two moments (original dishes and ones added later). "5 a day" style guideline rules become gram amounts (400 g of fruit and veg), which may read less familiarly.
- **Affects:** F7, F10, F10a, I2.

## 2026-12-19: One output per recipe
- **Decision:** a recipe makes exactly one output product.
- **Alternative:** several weighed outputs (broth and shredded chicken from one stock recipe).
- **Why:** nobody can tell how the ingredients' nutrients split between outputs; the app would have to ask the user or make up values. Adding outputs later only changes the recipes module.
- **Given up:** two-output cooking can't be modelled exactly.
- **Affects:** E1, E5.

## 2026-12-19: A cook can be undone only while its packages are untouched
- **Decision:** undoing a cook is allowed while none of the packages it drew from has been removed and its leftovers are untouched; otherwise the app refuses and says why. Undo writes reverse movements (nothing is deleted) and returns the plan entry to planned. It runs as a repeat-safe workflow.
- **Alternatives:** no undo; always allow undo, recreating removed packages; undo as much as possible and report the rest; allow undo as long as the cook's events are still kept (30 days).
- **Why:** without undo a mistaken "cooked" tap leaves stock wrong with no way to fix it, since manual amount corrections are out of scope. Limiting it to untouched packages keeps undo exact and easy to explain. Undo can't be tied to event retention: events only say *that* something changed, the movement log is the record of *what* changed, and a binned package can't sensibly be brought back.
- **Given up:** undo becomes unavailable as soon as any of the cook's packages is scanned out.
- **Affects:** F8a, D; erd.md section 12.

## 2026-12-19: A batch's nutrition is saved at cooking and deleted when no longer needed
- **Decision:** when a recipe is cooked, nutrition saves that batch's values per 100 g (and food-group grams). Leftovers use them, whatever later happens to the recipe or the stock. At the day-end workflow the rows are deleted once no package from the cook is left and every day that ate from it has been saved. Batches never create new foods: every batch is the recipe's one output product.
- **Alternatives:** calculate leftovers' nutrition live from the current recipe; version recipes and point each cook at its version.
- **Why:** frozen chili made in January shouldn't change because the recipe was edited in February, and a frozen brownie's chocolate range shouldn't move every time different chocolate is bought. It follows the same "the past stays as it was" rule as saved days. Deleting the rows once the leftovers are gone, decided by the user, keeps the database from filling with per-batch values.
- **Given up:** fixing a mistake in a recipe doesn't fix leftovers already made. One more small table, with a clean-up rule.
- **Affects:** D12, E4.

## 2026-12-19: Shelf life uses FoodKeeper's normal storage for each food
- **Decision:** the built-in table's sealed shelf life uses whichever of FoodKeeper's pantry or fridge times is the food's normal storage; opened uses the after-opening time.
- **Alternatives:** a pantry/fridge choice per food; always the shorter time.
- **Why:** simplicity: no storage locations, which the PRD left out.
- **Given up:** wrong for households that store a food differently (eggs on the counter vs in the fridge) until they override it.
- **Affects:** C2, C3.

## 2026-12-19: Densities are pre-filled from databases; a category never mixes g and ml without one (recipe lines: superseded by the assumed density, above)
- **Decision:** every food's density is filled automatically from food databases (USDA FoodData Central portion weights, public domain; the FAO/INFOODS density table only if its licence allows), shown with its source and editable. If a product in a mixed g/ml category still has no density, it's left out of the category's range and stock total and listed as a data gap.
- **Alternatives:** density optional and typed by the user (the earlier B8); show two ranges, one per unit; assume 1 g per ml.
- **Why:** decided by the user: densities are published for nearly every food, so the user shouldn't have to find them. When none is found, leaving the product out is correct; assuming 1 g/ml would be quietly wrong (oil 0.92, honey 1.4) and break "never makes up values".
- **Given up:** a category's range can be incomplete until a density is found or entered. Matching foods to density entries can pick a wrong match, which the shown source makes checkable. The FAO table's licence (published 2012, before FAO's open licence) must be confirmed before it ships.
- **Affects:** B5, B8, B11, D4.

## 2026-12-19: Recipe loops through categories are refused, and loud when created later
- **Decision:** a recipe can't be saved if it would use, at any depth, a category containing its own output or the output of a recipe that uses it. If a later category change creates such a loop, every recipe in it is marked broken with the loop named, and can't be calculated, planned or cooked until it's fixed.
- **Alternatives:** silently skip such outputs in ranges and deductions (the earlier proposal); detect loops only while calculating.
- **Why:** decided by the user, following "strict, and loud about errors". The catalog can't refuse the category change itself, because it must not know about recipes, so the recipes module catches it and makes it visible.
- **Given up:** some reasonable category setups ("Pasta sauce" holding homemade sauce while the sauce recipe uses "Pasta sauce") must be restructured, and a category edit can break recipes until it's fixed.
- **Affects:** E5.

## 2026-12-19: Strict, and loud about errors
- **Decision:** a product principle: when something is ambiguous or inconsistent, refuse it and say exactly why rather than guess or quietly work around it. When in doubt, start with fewer features and stricter rules and widen them when real use shows the need.
- **Alternative:** be forgiving: accept inconsistent input and handle it with hidden rules.
- **Why:** decided by the user: it's easier to add than to take away.
- **Given up:** users sometimes meet a refusal where a forgiving app would have carried on, and some features arrive later than they could have.
- **Affects:** all features; PRD section 4.

## 2026-12-19: Events are kept for 30 days
- **Decision:** each module deletes its saved events after 30 days. A receiver that was offline longer, or a module installed later, loads current state through the module's API and then follows new events.
- **Alternatives:** keep events forever; a shorter window (e.g. 7 days); keep them until every known receiver has read them.
- **Why:** proposed with the events design and accepted by the user. 30 days covers a self-hosted server that's off for a holiday or a module that breaks and waits for a fix, while keeping the event tables small. Keeping events until every receiver has read them would let one abandoned receiver keep them forever.
- **Given up:** events older than 30 days can't be replayed, so every module must also support filling a new receiver in from its API, and a receiver offline longer than that misses the detail of what changed in between (it sees only the current state).
- **Affects:** [erd.md](erd.md) section 12.

## 2026-12-19: Multi-module workflows are repeat-safe steps retried forward, with no workflow engine
- **Decision:** the four actions that span modules (cooking, putting shopping away, purging a household, the day-end snapshot) run in the host as plain code. The subject's ID is created first and every step carries it, so a repeated step changes nothing. A saved run record (`host_workflow_run`) lists the steps done; unfinished runs are retried forward on failure and at every start. No undo steps. The day-end snapshot is keyed by household and date and catches up after downtime. No workflow interface is defined until someone wants to plug in an engine.
- **Alternatives:** Temporal (a workflow engine with its own server and database); a durable-execution library inside the host (e.g. DBOS, Restate); defining a workflow interface now with this approach as its default implementation.
- **Why:** there are only four workflows, and they reuse pieces already in the design (IDs created by the caller, repeat-safe writes, saved events). None can fail for a business reason, because deductions record a shortfall instead of refusing (D11), so failures are only technical and retrying forward is always right: the hard part of such designs, undo steps, isn't needed. Temporal would add a server and a database to every self-hosted install and bring rules about replay-safe code that contributors would have to learn. An interface designed before a second implementation exists is usually shaped wrongly by guesses.
- **Given up:** retry logic is hand-written per workflow, which gets harder if workflows multiply. No built-in tools for seeing stuck runs beyond `last_error`. Plugging in Temporal later means designing the interface then.
- **Affects:** D7, F8, F10, G5, A7 (purge); [erd.md](erd.md) section 12.

## 2026-12-19: Modules trust a signed short-lived token carrying one typed request context
- **Decision:** every module call carries a `RequestContext` (user, person, household, role, permissions) defined once in `shared/`. In one process the host passes it directly; across processes it travels in a JWT signed by the host (EdDSA only, 5-minute expiry), which modules verify with the host's published public key and then validate with the same Zod schema. User-initiated module-to-module calls pass the user's token on; a module's own jobs get a narrowly scoped token. The ai module gets read-only permissions.
- **Alternatives:** trust headers set by the host on a private network; ask the identity module on every request; full OAuth 2 / OpenID Connect now; mutual TLS between services.
- **Why:** module code gets the identical typed context in both setups, so it's the same code and the same tests. Trusting headers would make household separation, the key security property for a hosting provider, depend on every self-hoster's network setup. Asking identity on every request makes identity a live dependency of every module, which breaks using a module outside Gramstock and makes one outage take down everything. Modules holding only a public key can't create tokens. Permissions in the token enforce "AI only suggests" in the system rather than in code. OAuth can be added later on the same tokens; mutual TLS proves which service is calling but not which user.
- **Given up:** a removed member keeps access for up to 5 minutes. Keys must be managed and rotated. JWT libraries have had algorithm-confusion bugs, so the accepted algorithm is fixed and only a well-tested library is used.
- **Affects:** A2, A6, A8, K; [erd.md](erd.md) section 12.

## 2026-12-19: Events are saved with the change and fetched by the receiver
- **Decision:** each module saves its events in its own table in the same transaction as the change (an outbox). Receivers fetch them with `GET /events?after=<id>` (optionally holding the connection open) and store their own position; in one process the host reads the same tables. Events are short (what changed, not the new state), use the CloudEvents envelope, are delivered at least once, and every receiver is repeat-safe.
- **Alternatives:** leave delivery to each host; webhooks (the sender pushes); a message broker (NATS, Redis Streams, RabbitMQ). "Event-driven architecture" is the style all of these implement, not an alternative to them. Temporal was also considered; it solves multi-step workflows, not broadcasting changes to unknown listeners (see the workflows entry above).
- **Why:** the saved-events table is needed even in one process, to close the gap where a crash saves a change but loses its event, so using it for delivery too means one mechanism. Webhooks would need the same table plus per-subscriber retry tracking. With fetching, a receiver that was down catches up by itself, a module installed later can read back through past events, order comes from the event IDs, and only the receiver has to reach the sender (easier on home networks). Nothing in Gramstock needs cross-module reactions within a second, and the load is tiny, so a broker would only add a server to every install. Short events keep the event contracts small (fewer fields to keep compatible) and make duplicates and wrong order harmless; receivers fetch current state through the typed API.
- **Given up:** a little delay compared with push, unless the connection is held open. Each module stores its own events, which are deleted after 30 days (see the retention entry above). Receivers make an extra API call when they need the new state. A provider needing a broker at scale must add one behind the host.
- **Affects:** all modules' events; [erd.md](erd.md) sections 3 and 12.

## 2026-12-19: Contracts as oRPC + Zod TypeScript packages
- **Decision:** each module's contract is a TypeScript package written before the code: oRPC routes (contract-first) with Zod schemas for every input, output, event and export file. Server, clients and validators all take their types from it. OpenAPI and JSON Schema are generated from it for other languages and for oasdiff's breaking-change check. Storage uses Drizzle ORM; boundaries are kept by pnpm workspaces, package `exports` and dependency-cruiser.
- **Alternatives:**
  - **TypeSpec** (the earlier plan): a contract language that compiles to OpenAPI. Its TypeScript server generator was still a preview, and its Zod generators are small projects, so types would come from a generation step that can lag behind.
  - **GraphQL** (with Pothos or schema-first, GraphQL Code Generator or gql.tada, GraphQL Inspector): just as typed, and the server enforces response shapes itself. Its federation fits "one food list, modules add fields" and would let a screen like Today load in one query. Rejected because modules mostly perform actions (cook, deduct, scan out) rather than serve a graph to browse; federation needs a gateway and puts cross-module dependencies into the schema; a shared multi-household instance would need query depth and cost limits and batched database lookups; fields are nullable by default and validation is shallow; and events and exports would still need separate schemas. It **can be added later** as an optional layer on top of the module APIs, built from the same contracts, without changing the modules.
  - **tRPC:** no language-neutral contract, so a backend in another language couldn't replace a module.
  - **ts-rest, Hono with zod-openapi:** similar ideas; oRPC is contract-first with OpenAPI output built in.
- **Why:** with TypeScript everywhere, inferring types from one schema leaves nothing to fall out of step, and the same Zod schemas validate at runtime. The generated OpenAPI file keeps the contract open to other languages.
- **Given up:** the source of truth is TypeScript, so a contributor in another language reads the generated OpenAPI file rather than the original. The project depends on oRPC, a younger library (v1 in December 2025) than OpenAPI generators or GraphQL tooling.
- **Affects:** [erd.md](erd.md) sections 2, 3, 10 and 11.

## 2026-12-19: TypeScript everywhere
- **Decision:** the host, every module, the storage adapters, the UI, scripts and tests are written in TypeScript, in its strictest settings.
- **Alternatives:** a Rust backend with a TypeScript UI; Python with type hints (rejected: hints are optional, many libraries lack them, and nothing enforces them at runtime).
- **Why:** one language means a contract's types are shared by the server, other modules and the UI without translating between languages. It has the most potential contributors, which matters for people taking modules and changing them.
- **Given up:** Rust's stronger guarantees and smaller, faster servers (relevant on a Raspberry Pi). TypeScript's types are erased at runtime, so validation where data arrives is required, and its escape hatches (`any`, `as`) have to be banned by lint rules.
- **Affects:** [erd.md](erd.md) section 11.

## 2026-12-19: Strong typing everywhere, contracts written first
- **Decision:** every language and tool in the project is strongly and statically typed, in its strictest mode. Contracts are written first, and all server types, clients, event and export types and runtime validators take their types from them (tools: see the oRPC + Zod entry). Data is validated wherever it enters a program. CI fails on edited generated code, on breaking contract changes without a major version, and on responses that don't match the contract.
- **Alternatives:** code-first (write the backend, generate the contract from it); hand-written clients; dynamically typed languages with optional type hints.
- **Why:** decided by the user, to avoid as many bugs from contract mismatches as possible. Contract-first follows from it: with code-first, the published contract is whatever the backend happens to do, so a change can slip into it unnoticed, and a non-reference backend has nothing fixed to match.
- **Given up:** more tooling and a code generation step, slower changes to a contract (edit, regenerate, then implement), and a smaller choice of languages (only those with strict typing and good generators). Contributors can't add quick untyped scripts.
- **Affects:** [erd.md](erd.md) sections 3 and 11.

## 2026-12-19: One repository, with modules anyone can take out
- **Decision:** Gramstock is developed in one repository. Each module's folder holds everything it needs (contract, code, storage adapters, UI, tests, licence), may use only `shared/` and other modules' contracts (checked in CI), is tested on its own, and is published as its own packages with its own version. Anyone can install a module, copy its folder, or split it into its own repo without cloning the rest.
- **Alternatives:** one repo per module, gathered in a parent repo with git submodules (the earlier plan); a handful of repos (contracts, server, web, data, deploy).
- **Why:** a change that crosses modules is one commit and one test run instead of a pull request per repo in a fixed order, which matters while the design still moves. The user wants people to take the parts they like and extend or change them, and separately published packages and self-contained folders give that without separate repos.
- **Given up:** a module's history, issues and releases share the repo with the others, and keeping modules separate depends on the CI check rather than on repo walls. A module that gets its own maintainers can still be split out later with its history.
- **Affects:** [erd.md](erd.md) sections 3 and 10.

## 2026-12-19: Each recipe owns a product in the food list
- **Decision:** every recipe has one output product in the catalog (marked "prepared"). Ingredients always point at a food; a sub-recipe is an ingredient whose food is another recipe's output.
- **Alternatives:** an ingredient that points at either a food or a recipe; a separate "recipe output" kind of food.
- **Why:** one kind of reference covers products, categories and sub-recipes. The dish can then sit in categories (E5a), be leftovers in stock (D12) and have a shelf life (C) with no special cases, and the catalog never needs to know about recipes.
- **Given up:** the food list holds a product per recipe that users didn't create by hand, which pickers and data-gap reports must handle. A recipe makes only one output (open question in E).
- **Affects:** B1, D12, E1, E5, E5a, F5.

## 2026-12-19: Modules share IDs, not foreign keys; referenced rows are archived
- **Decision:** a reference to another module's data is a plain UUIDv7, checked by the owning module's API, never a database foreign key. Foods, recipes and people are archived, never deleted.
- **Alternatives:** one shared database with foreign keys everywhere; hard deletes with cascades.
- **Why:** modules can live in separate databases or be replaced individually, and client-made IDs allow offline use later (J7). Archiving keeps history and other modules' references readable.
- **Given up:** the database can't enforce cross-module integrity, so the modules must (validation on write, events on archive). Archived rows pile up until a purge is designed.
- **Affects:** all modules; see [erd.md](erd.md) section 6.

## 2026-12-19: Stock and nutrition are separate modules
- **Decision:** nutrient values, ranges, targets and snapshots live in a nutrition module; packages, dates and deductions in a stock module. Neither needs the other. Where the PRD uses stock for nutrition (category ranges B5, automatic portions F3), nutrition asks stock for the in-stock products if stock is installed, and otherwise uses the B5a fallback (every product in the category).
- **Alternatives:** one food module holding both, as most pantry and nutrition apps do.
- **Why:** decided by the user, so each can be taken on its own (a pantry app without nutrition, a nutrition tracker without stock).
- **Given up:** a few rules need an interface and a fallback instead of a simple query, and leftovers' nutrition is computed from the recipe rather than kept on the package (open question in D).
- **Affects:** B3, B5, B5a, D12, F3; see [erd.md](erd.md) section 5.

## 2026-12-19: Modular, with swappable storage, backend and UI
- **Decision:** Gramstock is split into modules (identity, catalog, stock, recipes, nutrition, planner, shopping, ai) that can be combined into different apps. Storage, backend and UI are separate layers that meet at published contracts: an HTTP API and events per module, a storage port per module with a test suite, and a per-module export format.
- **Alternatives:** one application with a single schema and its own UI (Grocy, Tandoor, Mealie).
- **Why:** decided by the user, so anyone can reuse a piece or replace a layer.
- **Given up:** more design up front, and contracts that must be versioned and kept backward compatible.
- **Affects:** all of the ERD.

## 2026-12-19: Open source; money only from convenience
- **Decision:** all code is open source (MIT). If Gramstock makes money, it does so by selling convenience, such as hosting and AI integration, never by charging for access to code.
- **Alternatives:** open core (some features paid); a paid licence for commercial hosts.
- **Why:** decided by the user.
- **Given up:** with MIT, anyone can sell hosting of Gramstock too, so a paid offer has to win on convenience and trust.
- **Affects:** J, K; the ai module's provider adapters are where a paid AI service plugs in.

## 2026-12-19: Named Gramstock
- **Decision:** the app is called **Gramstock**: stock kept in grams, with a pun on soup stock. It replaces the working name "Vittles".
- **Alternatives:** Vittles (also a well-known London food newsletter); Demeter (a food certification mark since 1928, printed on real packaging, so confusing in a food app); Provender, Gramfare, Grampot (all clear); Tare, Grammage, Gramwise (already used by kitchen or nutrition tools, or close to one).
- **Why:** focusing on metric food gives the name a clear idea, and Gramstock says the core of the app in one word. No app by that name was found (2026-12-19).
- **Given up:** "gram" is common in cannabis apps and Instagram-style names, and Gramstock sounds less warm than Gramfare. The search was only for existing apps; a trademark check is still needed before a public release.
- **Affects:** all docs.

## 2026-12-19: One built-in guideline, averaged from reliable guidelines (superseded: WHO's, above)
- **Decision:** instead of a guideline per country (UK Eatwell, USDA MyPlate, …), the app has one built-in guideline made by averaging reliable dietary guidelines. Per-person goals and flags are filled from it and stay editable.
- **Alternatives:** launch with UK Eatwell and add country presets (the earlier plan); let each person pick a preset.
- **Why:** there's no need for different guidelines in different countries.
- **Given up:** the built-in guideline won't match any one official guideline exactly, so a user can't say they follow "Eatwell" or "MyPlate" as published. Averaging guidelines that group foods differently needs care (open question in I).
- **Affects:** A4, F7, I2, I3.

## 2026-12-19: MIT licence
- **Decision:** release under the MIT licence.
- **Alternative:** AGPL, which would make hosts who change the code share their changes (Mealie uses AGPL, Tandoor AGPL with the Commons Clause; Grocy uses MIT).
- **Why:** not stated.
- **Given up:** a hosting provider can modify Gramstock and keep those changes private.
- **Affects:** hosting (J), the provider use case in section 2.

## 2026-12-19: Finished weights are updated by hand until real use shows a problem
- **Decision:** no automatic handling of finished weights that drift between cooks. The user updates the weight by hand. Revisit after real use.
- **Alternatives:** an opt-in "weigh every cook" switch per recipe; ask for a weight once at each new batch size; average all weighings.
- **Why:** it probably won't be a problem for a consistent cook, and it can be addressed if it turns out to be one.
- **Given up:** if a batch is scaled, or water isn't weighed, nutrition per gram can be off by roughly the weight difference (a 10% heavier batch means about 10% less per gram) until the user re-weighs.
- **Affects:** E2, E7.

## 2026-12-19: Past days are saved as they were, never recalculated
- **Decision:** when a day ends, its plan entries' nutrition (values, ranges and the averages used for portions) is saved as a snapshot. Later changes to recipes, products, categories or stock never change it. Today and future days stay live.
- **Alternatives:** recalculate history whenever a recipe or food is edited (the earlier plan); freeze ranges but still recalculate on edits; let everything follow today's stock.
- **Why:** changing past values could get too complicated, and stock-based ranges would make history shift every time the household shops.
- **Given up:** fixing a mistake (a wrong nutrient value, a mis-weighed finished weight) doesn't correct past days; only today onwards.
- **Affects:** E4, F10.

## 2026-12-19: Nothing extra for outlier products in a range
- **Decision:** no setting to leave a product out of its categories' ranges.
- **Alternative:** a per-product "don't count in category ranges" switch.
- **Why:** keeps the rules simple. A household can put an odd product (a sugar-free bar) in its own sub-category, or make recipes more specific.
- **Given up:** one unusual product can make a whole category's range wide until the household reorganises it.
- **Affects:** B5.

## 2026-12-19: "Probably empty" packages wait for a scan-out or tap
- **Decision:** a package whose estimate reaches 0 stays "probably empty" until it is scanned out or tapped "used up". It never clears itself.
- **Alternatives:** clear automatically after some days; a one-tap "clear all probably empty".
- **Why:** scanning out is how drift gets fixed (D8); clearing packages silently would hide drift.
- **Given up:** probably-empty packages can pile up in the stock view if nobody scans them out.
- **Affects:** D10.

## 2026-12-19: Products and categories, matching Open Food Facts
- **Decision:** the barcoded things you buy (or loose ones) are **products**; collections of products or other categories are **categories**; **food** means either.
- **Alternatives:** "products and foods", "items and products".
- **Why:** Open Food Facts uses the same two words for the same two ideas, so imported data and the app use one vocabulary.
- **Given up:** "category" sounds like a label rather than something you cook with ("200 g of Chocolate"). Gramstock's categories also differ from Open Food Facts': each household defines its own, and they carry nutrition ranges.
- **Affects:** all of B; terminology everywhere.

## 2026-12-19: Loose foods are products, with exact nutrition
- **Decision:** loose foods with no barcode or brand count as products, with one exact set of nutrients from USDA or Open Food Facts. This covers fruit and veg sold loose, meat and fish from the counter, deli cheese, bakery bread, bulk-bin dry goods, home-grown food, and supermarket packs with a weighed price label.
- **Alternative:** treat them as categories, with a range or an estimate.
- **Why:** decided by the user; no reason was given.
- **Given up:** foods that vary a lot (mince at 5% vs 20% fat, different deli cheeses, bakery bread) show one exact value that may not match what was bought. A household that cares can make the variable food a category with a product for each variant ("Beef mince" containing "5% mince" and "20% mince"), and the range rule then applies.
- **Affects:** B1, B4.

## 2026-12-19: The app never asks which product a generic ingredient used
- **Decision:** for a category ingredient ("Chocolate"), the app never asks which product to use and never prompts the user to make a recipe more specific, in the recipe or when cooking. Stock deductions pick products automatically (opened first, then soonest-dated). Cooking never changes a recipe's nutrition.
- **Alternatives:** ask at cooking time; switch a cooked meal to the exact products deducted; suggest narrowing when a range straddles a target.
- **Why:** the user decides how strictly to write a recipe and how closely to follow it. Asking would be nagging, which goes against "accuracy is the user's choice".
- **Given up:** cooked meals stay a range even though the app knows which product was taken from stock, so history is less exact than it could be.
- **Affects:** D7, E1b, F6a, F8.

## 2026-12-19: Automatic portions balance on the average of the products in stock
- **Decision:** when a meal's nutrition is a range, automatic portions use each category ingredient at the plain average of its products in stock, per nutrient (or of the products the range falls back to, B5a). Each product counts once, however much of it is in stock.
- **Alternatives:** the middle of the min–max range; the cautious end per target (the maximum against kcal limits, the minimum against protein goals); an average weighted by the amount in stock.
- **Why:** it is the safest bet. Assume users pick a product from what's in stock at random, so the average of those products is the best single guess. The middle of the range was considered first, but one outlier pulls it away from what most of the stock is like (chocolates at 510, 520 and 600 kcal: middle 555, average 543). Users who track nutrients carefully will make their recipes specific, and then there is no range. The full range is still shown in totals and target checks (F6, F6a), so the uncertainty isn't hidden.
- **Given up:** on a day with wide ranges, portions can end up over or under target. A plain average ignores how much of each product is in stock. Weighting by amount was rejected because it would overcomplicate the rule for little gain.
- **Affects:** F3.

## 2026-12-19: A category's nutrition is a min–max range from what's in stock
- **Decision:** each nutrient of a category is shown as the minimum to maximum across the products in it that the household has in stock, falling back to all known products in it, then a USDA entry. The range carries through recipes, plan totals and target checks.
- **Alternatives:** a single "typical" value (an average, a purchase-weighted average, or one representative product).
- **Why:** a range shows the uncertainty honestly and is still useful. It lets the user decide whether to make a recipe more specific to get exact numbers.
- **Given up:** today's and future numbers move as stock changes (past days are saved, see below). One unusual product can make a range wide.
- **Affects:** B5, B5a, E1a, E4, F6, F6a, F11, H1.

## 2026-12-19: Categories nest freely, with several parents
- **Decision:** categories nest to any depth, and any food can belong to several categories. Settings flow down the tree; when two categories at the same distance disagree, the household picks the winner.
- **Alternative:** Grocy's single parent/child pair.
- **Why:** real foods belong to several groups ("Dark chocolate" sits under both "Chocolate" and "Baking"), and recipes and shopping need to refer to any level.
- **Given up:** inherited settings can conflict, so the household sometimes has to choose which one wins.
- **Checked against real use (2026-12-19):** the author's Grocy and Tandoor data never nests deeper than one level or gives a food two parents. Kept anyway: the user wanted deeper nesting but Grocy didn't allow it, and Tandoor's food tree was never tried, so the data shows the old apps' limits rather than the need.
- **Affects:** B2, B6, B10.

## By 2026-12-19: No servings; recipes have a finished weight, weighed once
- **Decision:** recipes have no servings. Each has a finished weight, weighed once and saved; portions are grams per person. Until weighed, the ingredient sum is used and marked "estimated".
- **Alternatives:** servings; weighing the finished dish at every cook.
- **Why:** "serves 4" hides how much people actually eat, and gram output lets one recipe feed another. Weighing once keeps cooking quick.
- **Given up:** dishes whose weight varies a lot between cooks (rice, reductions) are less accurate unless the user re-weighs (open question in E).
- **Affects:** E2, E3, E4, F3.

## By 2026-12-19: Stock is estimated, packages are facts
- **Decision:** cooking deducts amounts automatically, and scanning a package out removes it whatever amount was left on it. No manual amount corrections.
- **Alternatives:** weigh ingredients; correct package amounts by hand.
- **Why:** removes drift from untracked use without asking anyone to weigh anything.
- **Given up:** between scan-outs the total is only an estimate. Users keep a sealed spare of critical ingredients instead.
- **Affects:** D7, D8, D10, D11.

## By 2026-12-19: No portion limits
- **Decision:** automatic portions have no upper or lower limit.
- **Alternative:** cap portions at a sensible size.
- **Why:** a day with one planned meal really does need a huge portion to meet targets, and showing that is the honest answer.
- **Given up:** portions can look absurd on days that aren't fully planned.
- **Affects:** F3.

## By 2026-12-19: The plan is the record
- **Decision:** what was planned, with each person's portions, is the nutrition history. No separate food diary; unplanned eating is out of scope for now.
- **Alternative:** a diary of what was actually eaten.
- **Why:** one record instead of two, and no daily logging chore.
- **Given up:** snacks and meals outside the plan aren't counted.
- **Affects:** F10, section 7.

## By 2026-12-19: AI only suggests
- **Decision:** AI helpers are optional, off by default, and never change stock, plans or recipes without the user confirming. Every feature works without AI.
- **Alternative:** let AI act directly (e.g. plan the week, fix stock).
- **Why:** the core stays deterministic and predictable, and households that don't want AI lose nothing.
- **Given up:** helpers that save the most effort by acting on their own.
- **Affects:** all of K.
