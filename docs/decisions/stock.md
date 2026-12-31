# Decisions: Stock, expiry and shopping

Packages, dates, shelf lives, keeping stocked and the shopping list ([C](../features/c-expiry-defaults/prd.md), [D](../features/d-stock/prd.md), [G](../features/g-shopping/prd.md)). Part of the [decisions log](README.md). Newest first.

---

## 2026-12-31: The phone scanner app has one secret address for the household
- **Decision:** a scanner app (D17) posts to an address with a secret key in it. The household has one, which an organiser makes in the household settings. It is shown once, and a new one ends the old. The key can only send scans, and those scans are recorded without a person.
- **Alternatives:** (1) **An address for each person,** so that a scan says who made it. (2) **No key,** leaving that one route open to the network. (3) **The key in a header:** whether Binary Eye can send one is *unverified*.
- **Why:** a scanner app can't sign in, and an open route would let anyone on the network change the stock. One address is set up once and pasted into every phone. Addresses per person can be added later without changing how scans are handled.
- **Given up:** phone scans don't say who made them, and replacing the address means changing it on every phone. A key in an address can end up in a screenshot, a proxy's log or the app's own backup; whoever has it can add stock or take it out until it is replaced.
- **Affects:** D17, `host_scanner_key`, `stock_movement.person_id`, `stock_unknown_scan.person_id`.

## 2026-12-30: Choices made while building the shopping list, not yet confirmed
- **Decision:** chosen by the builder where no requirement or design said, for the user to confirm or change:
  - Free text has no amount, though the design shows "1 box" on one: [G4](../features/g-shopping/prd.md#g4-add-anything) gives it none.
  - Picking a food in the add box shows an optional amount beside it.
  - An entry opens from its row, to change its amount or words or to remove it.
  - "Clear ticked" is on the "Ticked" heading, clears the ticked entries on screen and doesn't ask first.
  - A not-stocked food can't be added by hand either ([B9a](../features/b-foods/prd.md#b9a-not-stocked-foods)).
- **Alternatives:** an amount on free text; controls on each row; asking before clearing.
- **Why:** each is the plainest control that lets the list be used.
- **Given up:** "a box of birthday candles" has to be typed into the words.
- **Affects:** G1, G4, G5; the shopping screen.

## 2026-12-30: Ticked entries leave the shopping list only when a person says so
- **Decision:** a ticked entry that isn't put away stays until "Clear ticked". Scanning a product in ticks and removes nothing.
- **Alternatives:** ticked entries leave by themselves after a day; a scan-in removes or ticks the entry for that product or its category.
- **Why:** a list that changes by itself changes under whoever is still shopping. A scan would have to guess which entry it answers: a category's, a product's, or none, when someone unpacks an older purchase.
- **Given up:** after scanning everything in, the entries are still there until someone ticks and clears them.
- **Affects:** G5, `shopping_entry`.

## 2026-12-29: When "expiring soon" starts is a household setting
- **Decision:** a number of days before a package's date, from 0 to 365, 7 until changed ([D14](../features/d-stock/prd.md#d14-expiry-list-and-reminder)). The stock view and Home both use it.
- **Alternatives:** keep it fixed at 7 days; a number on each shelf life.
- **Why:** how much warning is useful depends on how often a household shops and cooks, which only it knows. One number is enough to say that; one per shelf life would be a second thing to fill in on each.
- **Given up:** bread and tinned food get the same warning.
- **Affects:** D14, H2; `stock_household_settings`. Supersedes the fixed 7 days in [expiry is a filter of the stock view](#2026-12-22-expiry-is-a-filter-of-the-stock-view-not-a-screen-of-its-own).

## 2026-12-28: Only the narrowest Open Food Facts category counts
- **Decision:** a new product is like the products that have its narrowest Open Food Facts category (C2a). Otherwise the household's own categories are tried. The line under the suggestion names the products it is copied from.
- **Alternatives:** any category in common; the narrowest that any other product has, however broad; that only when two or more agree. For the line: the category's name, "Like your other canned vegetables".
- **Why:** a wrong suggestion is saved unless someone notices it, and a missing one only leaves the date to be asked for. Tried on the 142 products of the author's household that had both categories and a shelf life, each guessed from the others: the narrowest alone suggested for 32, rightly for 23; the narrowest any other had suggested for 110, rightly for 59, giving almond milk the coconut milk's shelf life. Only category codes are saved, so their words would be English, or whatever a volunteer typed, on every screen. Product names are the household's own, and show what was copied.
- **Given up:** most new products get nothing from Open Food Facts, also where a broader category would have been right. The line says which products, not what they have in common.
- **Affects:** C2a; `catalog_external_ref`.

## 2026-12-28: A shelf life's lengths keep the unit they were typed in
- **Decision:** each length is saved in whole days together with its unit: days, months (30 days) or years (365 days). It is shown and edited in that unit, and dates are worked out from the days.
- **Alternatives:** only days, always shown in days; only days, shown in the largest unit that fits.
- **Why:** a length then reads as the person and the package say it. From days alone, 60 days and 2 months can't be told apart, so one of them would come back as something nobody typed.
- **Given up:** one more field per length. Months and years still aren't calendar-exact: 12 months is 360 days. Two shelf lives that differ only in units count as the same, so "30 days" is refused beside "1 month".
- **Affects:** C2, C2b; `stock_shelf_life`. Changes "Shelf lives can be typed in months or years, and are saved as days", where the unit is forgotten.

## 2026-12-28: "Never expires" is a shelf life too, and no two are the same
- **Decision:** "doesn't expire" is one of a shelf life's date types, so a product has three choices: ask each time, a shelf life, or values of its own. Two shelf lives can't have the same values, and each has at least one length unless it doesn't expire. They have a page of their own under Foods. Deleting one that is in use can leave its values on each product. This is [as designed](<../../web/docs/design/Desktop/Shelf lives, with the editor.png>), except that the designs fill in values found by the barcode, which no source has ([no built-in values](../features/c-expiry-defaults/prd.md#c5-no-built-in-values)).
- **Alternatives:** "doesn't expire" as a choice of its own on the product; refusing only the same name; a list in the settings, with the editor opening over a product's form too.
- **Why:** everything about how a food keeps is then in one place and picked one way, and a food that doesn't expire can also be usually frozen. With two equal shelf lives nobody could tell which to pick, and the products that use them would count apart when one is suggested. One without any length says no more than asking each time. The page is about foods, so it is where foods are.
- **Given up:** a household needs a named shelf life before a product can say it doesn't expire, or sets it on the product itself. Two kinds of food that keep equally long share one shelf life until their values differ. The editor doesn't open over a product's form, so changing a shelf life means leaving it, and what wasn't saved there is lost. An edit can't be saved as a new shelf life for one product: that is set on the product.
- **Affects:** C1, C2, C2b, E5a, B17; `stock_shelf_life`, `stock_food_shelf_life`. Changes those parts of "A product picks one named shelf life".

## 2026-12-28: A product picks one named shelf life
- **Decision:** the household makes named shelf lives ("Canned goods"), each with a date type, the four shelf lives and "usually frozen". Each product picks one, or "doesn't expire", or to be asked for the date each time, or has custom values of its own. One editor makes and changes them, opened from a product's form and from a list in the settings. Categories have no dates, and nothing about dates is inherited. A new product starts with a suggestion, which is only a starting value. Editing a shelf life applies to every product that uses it, and one in use is deleted only by choosing what replaces it. Keep-stocked minimums stay on categories.
- **Alternatives:** settings on categories that pass down, the strictest winning; the same with a second category for how a food keeps ("Canned goods" beside "Green beans"), the household's pick between them winning; the values typed on every product.
- **Why:** how long a food keeps doesn't follow from what it is. Green beans come canned, fresh and frozen, so a shelf life on "Vegetables" gave the can a few days, and correcting that took a category for every such case. With one pick there is nothing to reconcile, and the product's form shows the whole answer. The values are still typed once, in one place, for every canned food.
- **Given up:** every product needs a pick of its own, so a category's shelf life no longer reaches products nobody has looked at, and changing a product's category doesn't change its dates. Custom values don't follow when a shelf life they started from is edited.
- **Affects:** B6, B11, B16, B17, B18, C1, C2, C2a, C2b, C5, C8 (dropped), D1, D3, D12; `stock_shelf_life`, `stock_food_shelf_life`, [ERD](../erd.md) section 7. Supersedes "Dates and shelf life belong to categories", except for keep-stocked minimums, and "Where categories disagree, the strictest wins". Changes "There is no built-in shelf-life table", where the household's values are on categories.

## 2026-12-28: Gramstock estimates dates, and never says food is safe
- **Status:** nobody with legal training has looked at this.
- **Decision:** a date the app worked out is marked "estimated", no text says that food is safe or still good, and a short notice says what the dates are and aren't (C11). Typical values from a published source (C12) wait until that is built and a lawyer has looked at them.
- **Alternatives:** a disclaimer only in the licence or in terms to accept at first run; no estimates at all, so every date is typed; notices only once outside values are offered.
- **Why:** someone can fall ill from food the app showed as in date. What prevents that is a person who knows the date is a guess at the moment they read it, which a text agreed to once doesn't do. The marks matter before any outside values exist, since the app already works out dates from what the household typed.
  - **A disclaimer can't be relied on alone.** The MIT licence says the software comes without warranty or liability, but in the EU the Product Liability Directive bars limiting or excluding liability to an injured person by contract ([Directive (EU) 2024/2853](https://eur-lex.europa.eu/legal-content/EN/TXT/?uri=CELEX:32024L2853), Article 15, checked 2026-12-28). It covers software put on the market after 9 December 2026.
  - **It doesn't apply to free and open-source software supplied outside a commercial activity** (Article 2(2)). Supplying it for a price is commercial (recital 14), so [selling hosting or AI](licensing-and-reuse.md#2026-12-19-open-source-money-only-from-convenience) would change this. Other countries' laws, how each EU country has put this one into its own, and other grounds for a claim are *unverified*.
- **Given up:** more words and marks on screens that should be quick to read. The app never reassures anyone that overdue food is probably still good, so some of it is thrown away. C12 needs a lawyer, which costs money.
- **Affects:** C1, C5, C11, C12, D13, D14, J1; the message files of `modules/catalog/ui`, `modules/stock/ui` and `modules/recipes/ui`; the root `LICENSE`.

## 2026-12-28: Open Food Facts' categories suggest a shelf life
- **Decision:** the Open Food Facts categories of a scanned product are saved with it. A new product is offered the shelf life that most of the household's products with like categories have (C2a), before the one most used in its own categories.
- **Alternatives:** shelf-life values from Open Food Facts; only the household's own categories; matching on names.
- **Why:** Open Food Facts has no field for how long a food keeps ([field list](https://static.openfoodfacts.org/data/data-fields.txt), checked 2026-12-28), but its categories tell canned vegetables from fresh ones, which a household's "Green beans" doesn't.
- **Given up:** it suggests nothing until some products with like categories have a pick, and the categories are entered by volunteers, so a suggestion can be wrong. It is shown to check before saving.
- **Affects:** C2a, D3, `catalog_external_ref`. Changes "Category suggestions for a scanned product wait", where the categories aren't saved.

## 2026-12-28: There is no built-in shelf-life table
- **Decision:** shelf lives are only what the household sets on its categories; nothing fills them in. Where none applies, a sealed or frozen package needs a typed date (`date_required`), and opening, freezing or thawing leaves the date as it is.
- **Alternatives:** a table from USDA FoodKeeper that fills them in, at a level of caution the household chooses, with rough defaults by food group for what it can't match.
- **Why:** filling them in isn't needed: a household that doesn't want to set values product by product puts cautious ones on broad categories, which [cover everything inside](#2026-12-27-dates-and-shelf-life-belong-to-categories-for-dates-and-shelf-life-superseded-by-one-named-shelf-life-per-product).
- **Given up:** a new household types dates until it has set some shelf lives.
- **Affects:** C3, C4, C7 and C10, which are dropped; C8; [C's ERD](../features/c-expiry-defaults/erd.md). Supersedes "Shelf life uses FoodKeeper's normal storage for each food" and "Until the shelf-life table exists, a package with no default needs a typed date".

## 2026-12-27: A keep-stocked minimum is an amount
- **Decision:** a minimum is an amount in g or ml, on a category. There is no minimum in sealed packages.
- **Alternatives:** an amount or a number of sealed packages.
- **Why:** one kind of minimum, as the food form is designed. A minimum in packages can be looked at again when the shopping list is built.
- **Given up:** "two cans in the cupboard" has to be said in grams, and an opened package's estimated amount counts towards it.
- **Affects:** B9, G3, `stock_keep_stocked`. Supersedes "Keep-stocked minimums can be a number of sealed packages".

## 2026-12-27: Dates and shelf life belong to categories (for dates and shelf life, superseded by [one named shelf life per product](#2026-12-28-a-product-picks-one-named-shelf-life))
- **Decision:** date type, shelf lives and "usually frozen" are set on categories only and pass down to every product inside, at any depth. Keep-stocked minimums are on categories too, and don't pass down. A product shows what it gets and from where.
- **Alternatives:** settings on products too, with the product's own value winning; settings that reach only the products directly inside, as the food form's designs say; exactly one direct category per product, so that nothing could disagree.
- **Why:** a value is set in one place, once, as high up as it holds, and everything below it has it, so products are complete without settings of their own. A product that differs goes in a category that says so. One category per product would keep a dish from being both leftovers and pasta sauce, and not every pasta sauce is a leftover.
- **Given up:** a value set high up reaches products nobody was thinking of. A product's dates are changed on a category's form, one step away from its own.
- **Affects:** B6, B9, B16, B17, C1, C2, C5, D1, D3, G3; `stock_food_shelf_life`, `stock_keep_stocked`, [ERD](../erd.md) section 7. Supersedes "A new product starts as best before" and "A food needs a date type before it can be stocked".

## 2026-12-27: Where categories disagree, the strictest wins (superseded by [one named shelf life per product](#2026-12-28-a-product-picks-one-named-shelf-life))
- **Decision:** a category's date type, shelf lives and "usually frozen" overrule those of a category it is inside. Of the values left, use by wins over best before and either over doesn't expire, the shortest shelf life counts, and not frozen wins over frozen. Each value is taken on its own, and nobody is asked to pick.
- **Alternatives:** no value until the household picks a category, as for food group and unit weight (B6); the category the fewest steps from the product wins; every category a product is directly in counting, even one around another of them.
- **Why:** a missing warning is worse than one too many, and every product has a value without anyone being asked. Overruling only along the way down lets a narrower category correct a broad one, however many steps each is from the product.
- **Given up:** of two categories that aren't inside each other, a product can't be given the longer shelf life except by setting it on a category inside both.
- **Affects:** C1, C2, D1, D5, D6.

## 2026-12-28: Sealed packages follow a corrected package size
- **Decision:** when a product's package size is changed, its sealed, full packages of the old size take the new one. Opened packages keep theirs until their amount is corrected, which can go up to the new size (D18). A loose product made packaged changes no package.
- **Alternatives:** every package keeps the size it was added with and is corrected one by one; opened packages change too.
- **Why:** [another size is another product](foods.md#2026-12-27-a-product-has-one-package-size-and-its-barcodes-have-no-amount), so a changed size is a mistake being put right, and an untouched package holds what the product says. Typed wrong once, it shouldn't have to be fixed on every package.
- **Given up:** what is left in an opened package can't be worked out from a wrong size. A product whose size is changed because the shop's pack changed, instead of making another product, changes the old packages too.
- **Affects:** D18, B3; `stock_movement` kind `set_size`; `stock_subscription`, the first module to follow another's events (ERD section 12).

## 2026-12-27: A package's amount and date can be corrected by hand
- **Decision:** the package's card has Change amount and Change date (D18), [as designed](<../../web/docs/design/Desktop/Stock, changing an amount.png>). A hand amount that is below a full sealed package opens it, with the opened shelf life, as any other taking out does (D5). Undoing a cook adds nothing back on top of an amount typed since.
- **Alternatives:** only scanning out fixes amounts, and a wrong date needs the package undone and added again.
- **Why:** an estimate or a default date that is known to be wrong can be put right where it is seen. A [scan-in that needs nothing typed](#2026-12-27-a-scan-in-that-needs-nothing-typed-is-added-at-once) takes the default date, so the printed one has to be enterable afterwards.
- **Given up:** a hand correction can be wrong too, and a package whose amount or date was changed can no longer be taken back with Undo (D16), nor leftovers' cook undone.
- **Affects:** D18, D16, F8a; `stock_movement` kinds; supersedes "no manual amount corrections" below.

## 2026-12-27: A scan-in that needs nothing typed is added at once
- **Decision:** a known barcode scanned in is added without a box or button, by the camera or a phone scanner, with its default date, or none for a food that doesn't expire. Something is asked for only where the add can't be made without it: the amount of a loose product, or the date of a food with no default shelf life.
- **Alternatives:** an entry for every scan, with the date optional; adding at once only foods that don't expire.
- **Why:** unpacking known things is then one scan each, much easier than a scan and a press.
- **Given up:** the printed date of a food with a default can't be typed while scanning it in, it is [changed on the package afterwards](#2026-12-27-a-packages-amount-and-date-can-be-corrected-by-hand) (D18). A wrong scan is added before anyone sees it, and Undo is how it is taken back.
- **Affects:** C6, D1, D3, D17; `modules/stock`, `host/src/scanner.ts`.

## 2026-12-27: A new product starts as best before (superseded by [dates belong to categories](#2026-12-27-dates-and-shelf-life-belong-to-categories-for-dates-and-shelf-life-superseded-by-one-named-shelf-life-per-product))
- **Decision:** the food form pre-fills a new product's date type with best before, and refuses to save a new product set to "same as its category" while it is in no category. A new category starts with none.
- **Alternatives:** start at "same as its category" and only refuse it without a category; pre-fill only while the product is in no category.
- **Why:** a product with no date type can't take a package, and the scan screen has nowhere to set one. Most printed dates are best-before dates, and the value is on the form to check before saving.
- **Given up:** the pre-filled value is the product's own, so it wins over its category's (B6). A product put in a use-by category needs the box changed to "use by" or "same as its category", or a passed date shows as overdue instead of expired.
- **Affects:** B17, C1. The shelf-life table (C3) will pre-fill from the food itself.

---

## 2026-12-26: Stock is shared between g and ml in each package's own unit
- **Status:** the limit under "Given up" is proposed, not yet confirmed.
- **Decision:** a package stays in its product's measure. When a food measured the other way draws on it, the amounts are converted by the product's density, with a rate for each food and source in the one rule that shares stock (`shareOut`).
- **Alternatives:** convert everything to grams before sharing; keep the two measures apart and serve one after the other.
- **Why:** one bottle can be wanted in ml by a recipe asking for that product and in g through its category. A common unit would need a density for every product, also where nothing is converted; serving the measures apart would count the bottle twice or lose what a better sharing covers. Where all measures match, the sharing is unchanged.
- **Given up:** when products of different densities are wanted both in g and in ml at once, the sharing may not be the best possible, so a batch can be called short that another sharing would cover. Nothing is counted twice.
- **Affects:** B8, D4, D7, E8, F9; [D's ERD](../features/d-stock/erd.md).

## 2026-12-24: Food past its date is a last resort, and the person is asked before cooking
- **Decision:** cooking takes packages past their date after all others. Only when the rest don't cover the batch does the app warn (E8a) and ask, before cooking starts, whether to use each one, with no answer filled in and none remembered (D7a).
- **Alternatives:** take them in the usual order and only warn; warn or ask about any old package; ask in the cook confirmation, once the food is already used.
- **Why:** opening another can from the pantry is no problem; having to go to the shop is a big one, so that is what has to be known before starting. Whether old food is still good is a person's judgement, case by case. Where judgement is involved, the app asks and doesn't assume.
- **Given up:** someone who would happily use an overdue package first isn't offered it, so it can stay on the shelf until they notice it in the stock view.
- **Affects:** C1, D7, D7a, D8, D11, E8a, E11, F8; [D's ERD](../features/d-stock/erd.md). Supersedes when to warn in [the recipes decision](recipes.md#2026-12-24-a-recipe-warns-when-cooking-it-would-use-food-past-its-date-when-to-warn-superseded-by-a-last-resort).

## 2026-12-24: A shortfall is a message on Today, naming the recipe and date
- **Decision:** the warning comes before cooking, where the recipe shows what there isn't enough of (E8). If a cook still asks for more than the records hold, the recipe and date are kept, and Today shows them as a message once it is built. The stock view shows nothing.
- **Alternatives:** a "Check stock" filter in the stock view; flagged foods as rows in it, with a badge; a box above its list.
- **Why:** a food that ran out may have no row in a list of what is in stock, and the warning that matters is the one before cooking. Today already gathers what needs attention (H2).
- **Given up:** nothing shows a shortfall until Today is built.
- **Affects:** D11, H2; [D's ERD](../features/d-stock/erd.md). The shortfall holds the food, amount, date and cook, so the message is written from those and no sentence is stored.

## 2026-12-24: Cooking opens a sealed package it takes part of
- **Decision:** when a cook takes some of a sealed package and leaves some, the package is opened, and its date changes as for any opening (D5). Undoing the cook seals it again with its old date.
- **Alternatives:** lower the amount and leave the package sealed until someone opens it.
- **Why:** to take some out, it has been opened. Left sealed it would keep the sealed date, which is too late, and be drawn from after packages opened later.
- **Given up:** one cook can shorten dates without a person tapping "open".
- **Affects:** D5, D7, F8a; [D's ERD](../features/d-stock/erd.md).

## 2026-12-24: The last hour's scans are part of the scan screen
- **Decision:** there is one scan screen, `/scan`. It always shows what was scanned in during the last hour from any device (D16), this one included, beside the camera on a wide screen and under it on a phone. A scan-in appears only there. The screen's own log holds what that list can't: scans in the other modes and what went wrong. Not yet confirmed: keeping that log, and the layout.
- **Alternatives:** a second screen at `/scan/recent` with the list in place of the camera, for a screen in the kitchen.
- **Why:** the distinction isn't needed.
- **Given up:** a screen that only watches also has the camera on where it has one, and opening it sets the shared mode to Purchase (D17).
- **Affects:** D16, D17; `modules/stock/ui`, [navigation](../../web/docs/navigation.md).

## 2026-12-24: A scanner app can send scans, and the host acts on them in the mode chosen last
- **Decision:** a scanner app on a phone posts barcodes to the host (D17). The host keeps one scan mode per household, set by whatever a screen sent last (opening the scan screen sends Purchase; choosing a button there sends that mode), and does the stock change itself. The buttons read Purchase, Consume, Open and Bin. Bin is a fourth mode button, in place of the "thrown away" tick under scan out. A scan-in is added, or waits on a scan screen for what it is missing, [as the camera's is](#2026-12-27-a-scan-in-that-needs-nothing-typed-is-added-at-once). Not yet confirmed: the mode, the waiting scans and the latest results are kept in memory, so a restart forgets them.
- **Alternatives:** every open scan screen acting on the scan; one screen chosen to receive phone scans.
- **Why:** with the screens acting, two open screens would take out two packages for one scan. A chosen screen would need to stay open. The host acts once and scan out, open and bin need no screen at all.
- **Given up:** the mode is shared, so choosing it on one screen changes it on all of them, including what their cameras do. The camera is no longer the only scanner ([phone camera only](product.md#2026-12-19-phone-camera-only-at-launch)), though the web app's camera still works without any app.
- **Affects:** D17, D1, D5, D8, D9; `host/src/scanner.ts`, `shared/src/scanner.ts`, `modules/stock/ui`; [ERD](../erd.md) section 12.

## 2026-12-24: A wrong scan-in can be undone from the last hour's list
- **Decision:** each package in the "scanned in, last hour" list (D16) has Undo. It takes the package out of stock as never added, neither used up nor binned, and is refused once the package has been opened, frozen, drawn from or removed. The scan screen's own log has no Undo yet.
- **Alternatives:** leave Undo out until it is decided for every list; undo as a normal "used up" removal.
- **Why:** the design shows it. Counting a wrong scan as used up would put a whole package into the drift report (D15) and the waste overview as if it had been eaten.
- **Given up:** a package opened or frozen by mistake after the scan can't be taken back, only scanned out.
- **Affects:** D16, D9, D15; [D's ERD](../features/d-stock/erd.md).

## 2026-12-24: An unknown barcode leaves the last hour's list once a product has it
- **Decision:** an unknown barcode in the D16 list is shown until a product has the barcode, attached or newly saved, on any device. A barcode scanned twice shows once. Not yet confirmed: showing a twice-scanned barcode once.
- **Alternatives:** keep the line until a package of that product is scanned in; keep it for the whole hour without its button.
- **Why:** the line is there to get the barcode into the food list; once it is, nothing is left to do on it.
- **Given up:** a barcode attached without scanning the package in again leaves no reminder that the package isn't in stock.
- **Affects:** D16, D3.

## 2026-12-23: An unknown barcode is attached or created from a panel on the scan screen, and a new product returns there
- **Decision:** "Add it as a food" on an unknown scan opens a panel over the scan screen: find a product by name or brand and add the barcode to it, or create a new product ([design](<../../web/docs/design/Desktop/Scan, add an unknown barcode.png>)). An attached barcode of a packaged product takes the amount one package holds (B3). Saving a new product from a barcode that was being scanned in goes back to the scan screen and scans it in; from scan out or open, the form stays.
- **Alternatives:** for attaching, a "Already have this food?" box on the new-product form; after saving, staying on the form.
- **Why:** attaching is one short choice, so it shouldn't need the whole food form, a lookup at Open Food Facts or leaving the scan screen. After saving, the package is still in the person's hand, so unpacking carries on with it (D2).
- **Given up:** the list of what was scanned so far is lost when the food form is opened and saved (the last hour's list, D16, keeps what was scanned in).
- **Affects:** D3, D2, B3; `modules/stock/ui`.

## 2026-12-23: Category suggestions for a scanned product wait
- **Decision:** D3's suggestions of categories, from the product's Open Food Facts codes and from similar products, are built later, not with camera scanning. Categories are added with the plus on the food form.
- **Alternatives:** suggest the household's own categories now, from products with the same codes; also offer new categories named after Open Food Facts' ones.
- **Why:** suggestions from the household's own categories would offer nothing until some products are categorised, and no design shows them.
- **Given up:** every new product is categorised by hand, and the codes the lookup returns aren't saved, so products added before this is built have none.
- **Affects:** D3, B16.

## 2026-12-23: Stock is grouped by category, at a level the person chooses
- **Decision:** the stock view (D13) groups products under their categories. It starts with each product under the categories it is directly in; Broader and More detail move up towards the top categories or down to one row per product. A product in two categories at the shown level counts in each, and the view says so. Frozen packages are marked on their row ("some frozen") instead of filling a section of their own. Drawn in the [designs](../../web/docs/README.md#the-designs). The chosen level is remembered in the browser, so leaving the view and coming back keeps it.
- **Alternatives:** (1) **One row per product,** in a not-frozen and a frozen section. (2) **A fixed grouping,** such as top categories only.
- **Why:** with hundreds of products, "how much pasta do we have" is answered by a category, not by scrolling past every brand and size. The smallest categories are the default because they group like with like ("Dark chocolate") without hiding much; the levels let the same view answer "what snacks are there" and "which 100 g bar is opening soon". Categories already exist for recipes and keep-stocked (B1, B9), so the grouping costs the household no extra work.
- **Given up:** a product in two categories appears twice at some levels, so row totals at one level can add up to more than the stock. Frozen stock no longer has its own list: finding everything in the freezer means reading the marks. A household that never makes categories sees one row per product.
- **Affects:** D4, D13, D14; [earlier decision on the table](#2026-12-21-the-stock-view-is-a-dense-table-details-open-in-a-side-panel-or-a-modal); `modules/stock/ui`.

## 2026-12-22: The scan screen handles one product at a time, and "open" opens the next sealed package
- **Decision:** `/scan` has three modes. **Scan in** (unpacking mode, D2) keeps the camera on: a known barcode is [added at once](#2026-12-27-a-scan-in-that-needs-nothing-typed-is-added-at-once). One that needs something typed opens a small entry under the picture, where Add puts the packages in and frees the camera and Skip drops the scan. While an entry is open the camera reads nothing, so a second product can't arrive before the first has its date. **Scan out** takes out the package a deduction would draw next (D8), as binned if "thrown away" is ticked (D9), at once with no confirmation. **Open** (D5) opens the first sealed, unfrozen, non-empty package in the order deductions draw from, so an already open package is never "opened" again. The camera sees a held-up barcode many times a second, so a code held up is one scan however long it stays; a different code, or the same one after 3 seconds out of sight, is a new scan. A beep sounds when a barcode is recognised, where the browser allows sound. An unknown barcode (D3) links to the food form with the barcode already in its first barcode box; a typed barcode takes the same path as a scanned one. Until the shelf-life table exists a food with no default is refused with `date_required`, which opens the entry.
- **Alternatives:** (1) queue scans while a date is being typed; (2) one date for a whole batch of scans; (3) a confirmation after each scan-out; (4) "open" opening the package scan-out would remove (an open one first).
- **Why:** unpacking is one product in the hand at a time, and a date belongs to the package in the hand, so a queue or a shared date would attach a date to the wrong product. Scan-out is the quick, frequent action that keeps stock honest (D8), so it should cost one scan, as Grocy's consume-by-scan does; a wrong one is visible in the log line that names what was taken. "Open" has to pick a sealed package, because opening an open one is refused (`package_already_open`) and the deduction order puts open ones first.
- **Given up:** two products can't be scanned before the first one is added or skipped. A scan-out can't be undone from the screen (undo comes with D15's history). A second package of the same product needs the barcode out of sight for 3 seconds first, unless an entry was closed in between (closing it clears the last code).
- **Affects:** D1, D2, D3, D5, D8, D9; `modules/stock/ui` (`scan-view.tsx`, `barcode-camera.tsx`, `scan-model.ts`). Adds the runtime dependencies `barcode-detector` 3.2.6 (MIT) and `zxing-wasm` 3.1.9 (MIT, built on Apache-2.0 ZXing-C++), chosen in the [scanning decision](product.md#2026-12-22-scanning-is-built-into-the-web-app-not-borrowed-from-the-grocy-app-or-a-small-scanner-app) and [reuse.md](../reuse.md).

---

## 2026-12-22: Expiry is a filter of the stock view, not a screen of its own
- **Decision:** there is no expiry page. The stock view's status filters (expired, overdue, expiring soon), each with a count, answer "what is expiring"; the rows are tinted and badged by status, and the actions are right there. The `expiryList` operation stays: it feeds those filters and counts, and a package whose date type is unknown (`unknown_type`) is left out of it, since no status can be told; it stays visible in the stock view.
- **Alternatives:** a separate read-only `/expiring` screen with a 3, 7, 14 or 30 day window, grouped worst first.
- **Why:** the information is the same as the filters', and a second screen is one more place to keep in step and one more tab on a phone. Keep it small.
- **Given up:** a look-ahead window other than the fixed 7 days of "expiring soon", and a worst-first grouped view; the daily reminder (D14) will have to land on the stock view with a filter.
- **Affects:** D13, D14; `modules/stock/ui`, `web`.

## 2026-12-21: A printed date is typed day-month-year unless the household changes it
- **Decision:** the digits typed from a package (C6) are read as day, month, year (DDMMYY) by default. The household can switch to month, day, year (MMDDYY) on the settings page; the choice is stock's household setting `printed_date_order` (`dmy` or `mdy`), shared by every phone in the household. The date box names the format it expects, with an example, and shows how the typed digits were read; a date that does not exist is explained as it is typed and blocks the Add button. Month and year alone stay month, then year in both orders.
- **Alternatives:** the order of the person's locale, read from `Intl` (the earlier rule); a setting kept per device in the browser; a setting per person (no person settings exist until the identity module is built).
- **Why:** the order printed on a package follows where it was made, not the language of the app, and the author's household wants one order by default and the choice to change it. A household setting means every phone types dates the same way and a new phone needs no setup; the settings table already exists and is the one place a household's stock choices live. Showing the format and the reading catches a swapped day and month before it is saved, which a silent wrong date would not.
- **Given up:** the locale no longer picks the order, so a household whose language writes dates month-first must switch once. The order is the household's, not each person's: two people who type differently in one household can't both be served until it moves to a per-person setting with the identity module.
- **Affects:** C6, L3; `shared/` (`parsePrintedDate` takes the order), stock contract 0.2.0.

## 2026-12-21: The stock view is a dense table; details open in a side panel or a modal
- **Decision:** the stock view (D13) is a dense table, one row per category or product at the level chosen ([grouped by category](#2026-12-23-stock-is-grouped-by-category-at-a-level-the-person-chooses)): name, total amount, and how far away the earliest date is. Choosing a row shows its details (a category's products; a product's packages with their marks, what each date means and the actions): in a panel on the right on a wide screen (1024 px and up), where the list stays visible beside it, and over the list on a smaller one. Rows never expand in place. The row's edge and tint show the worst status among its packages (red expired, amber overdue, yellow expiring soon). A search box (name or brand, case and accents ignored) and filters for expiring soon, overdue and expired sit above, and the columns can be sorted. What a date means is looked up only for the product whose details are showing. The screen makes four catalog and stock reads for the whole list (packages; the products in them; every food, for category names; every membership), never one per food.
- **Alternatives:** a card per food with every package listed (the first version: about 5 foods per screen); a row per package; paging or infinite scroll for long lists; rows that expand in place (the second version: it shifts the list under the reader's eyes and loses their place in a long list).
- **Why:** with 300 or more foods, scanning and finding must be fast, and the author's Grocy stock overview is a dense table with search, filters and coloured rows, which works. Most actions are on one package of a food, so they belong one click down, not on every row; a side panel keeps the list in place while the details change, and a modal suits a phone, where there is no room beside the list. One call for names (about 40 foods per screen and one request, tested with 350 made-up foods) keeps the page quick as the list grows.
- **Given up:** a package's actions need a click to open the details. A phone shows only the name and the amount. The whole list is loaded and drawn at once (350 foods render in about a quarter of a second on the host; the page is about 1 MB with its data), so a household with several thousand foods will need paging or a virtual list.
- **Affects:** D13, D14, J2; `modules/stock/ui`, catalog contract (`getFoods`, `listMemberships`).

---

## 2026-12-21: "Binned" is recorded from launch, before anything reports it
- **Decision:** a scan-out can be marked "binned" from launch (D9), and the stock module stores it, but nothing shows it until the waste overview (D15, later) is built.
- **Alternatives:** make D9 later too, with D15; or bring the waste overview forward to launch.
- **Why:** the choice is already built into the stock module, and recording it from the first day means a later waste overview has the household's whole history to report on.
- **Given up:** the "used up or binned" choice is asked for before the household gets anything back from it.
- **Affects:** D9, D15; `stock_package.removed_as` in [D's ERD](../features/d-stock/erd.md).

## 2026-12-21: A food needs a date type before it can be stocked (superseded by [dates belong to categories](#2026-12-27-dates-and-shelf-life-belong-to-categories-for-dates-and-shelf-life-superseded-by-one-named-shelf-life-per-product))
- **Decision:** adding a package is refused with `date_type_required` while the food has no date type: never set on the food or a category above it, or the categories disagree and nobody has picked (B6). With a date type, the person either types the printed date or accepts the food's default shelf life; with neither, the add is refused with `date_required` (see the entry below, which this refines). The date type "doesn't expire" is a date type, so such foods need no date.
- **Alternatives:** accept a typed date for a food with no date type and list the package as `unknown_type` once its date passes; assume best before for foods with no date type.
- **Why:** every package should know what its date means, so overdue and expired are always told apart. Grocy's way is the model: a food with no default asks for the date at every add, and the date type is chosen once. What's wanted beyond Grocy is sensible defaults the first time a food is added, which the built-in shelf-life table gives (C3, C7): the date type and shelf lives then come pre-filled, and the household confirms them.
- **Given up:** until that table exists, a brand-new food needs a date type set (in the create form, B17) before its first package. `unknown_type` in the expiry list remains possible for packages whose food later lost its date type.
- **Affects:** C1, C3, C7, D1, D14; refines the entry below on the interim `date_required` rule.

## 2026-12-21: Until the shelf-life table exists, a package with no default needs a typed date (superseded by [no built-in table](#2026-12-28-there-is-no-built-in-shelf-life-table))
- **Decision:** adding a package works out its date from the household's own shelf-life settings for the package's state (sealed, or frozen for a food usually frozen). If there is none and no date was typed, the add is refused with `date_required`; a typed date is accepted when the food has a date type (a food with none is refused, see the entry above). A food whose date type is "doesn't expire" needs no date and refuses a typed one. The rule goes when the table is built, because its group defaults then give every food something.
- **Alternatives:** a placeholder date such as today + a fixed number of days; leaving the date empty and listing the package as "date unknown"; typing the table's values by hand.
- **Why:** an invented default is a silent guess against the strict principle, and typing FoodKeeper values by hand is forbidden (code.md: reference data comes from a named source). A refusal is loud and costs one typed date, which is what the author does in Grocy anyway (4 of 5 purchases).
- **Given up:** until the table exists, adding a package without a date or a setting takes one more step. 
- **Affects:** C1, C2, C6, C7, D1, D14.

## 2026-12-21: The order packages are drawn in, and what a scan-out removes
- **Decision:** one order serves scan-outs now and cooking's deductions later: a package that is probably empty (D10) first, then opened ones, then the soonest date, with frozen packages last of all. Packages with no date come after dated ones, and the oldest package (the smaller ID) settles any tie. A scan-out removes the first package in that order, whatever amount is left on it.
- **Alternatives:** Grocy's order (opened first, then soonest date, then the oldest purchase), which has no frozen state and no probably-empty state; putting frozen packages first because they keep longest; letting the person pick the package on every scan-out.
- **Why:** D7, D8 and D10 give the pieces: opened first, then soonest date, frozen last, and the probably-empty package is "the next package a scan-out removes". Combining them needed two choices the PRD doesn't state: probably-empty before opened (so a package at 0 never sits behind others), and no date after a date (a package that never expires is the last to worry about). Grocy's order is the proven base; the rest is what Gramstock's states add.
- **Given up:** an opened but frozen package is drawn after every sealed unfrozen one, even a sealed one that expires later. Which package a scan-out removes is the app's choice, not the person's, as D8 intends.
- **Affects:** D7, D8, D10; `modules/stock/src/order.ts`. Ported from Grocy's `stock_next_use` view (MIT, see `modules/stock/LICENSE`).

## 2026-12-21: Each action on a package carries a movement ID the caller chose
- **Decision:** opening, freezing, thawing, tapping out and scanning out each take a movement ID. Sending the same action with the same ID again returns the same result and writes nothing; the same ID used for any other action is refused (`movement_id_in_use`). Adding packages is repeat-safe through the package IDs the caller chose.
- **Alternatives:** judging a repeat by the package's state (opening an open package does nothing), which makes a retry succeed but also hides a real second tap; a request ID in an HTTP header, which the module couldn't see; refusing every repeat.
- **Why:** ERD rule 6.8 wants every write repeat-safe when it carries a caller-chosen ID, and a scan-out is the case that needs it most: a product-level scan-out repeated after a lost response would remove a second package, which is the drift the app exists to correct. The movement is already written for every change, so its ID costs nothing extra to store.
- **Given up:** the caller makes a second ID per action, and a person who really does want to open an already open package is told so (`package_already_open`) rather than silently accepted.
- **Affects:** D5, D6, D8, D9; ERD section 6, rule 9.

## 2026-12-21: A frozen package can be opened; a state with no shelf life leaves the date as it is
- **Decision:** a frozen package can be opened, and stays frozen: its date stays the frozen one, because the opened shelf life is for food that is not frozen. Opening (when not frozen), freezing and thawing set the date from the shelf life of the new state; if the food has none for that state (or the setting is in conflict, B6), the date is left as it is. A package with no date keeps none. Freezing again forgets the earlier thaw.
- **Alternatives:** refuse opening a frozen package until it is thawed; treat opening a frozen package as thawing it; refuse any change until the food has the setting.
- **Why:** a bag of frozen fruit is opened to make a smoothie and goes back in the freezer, so refusing would block ordinary use. Leaving the date alone when there is no information for the new state is what "don't invent data" asks for, and refusing a physical event because a setting is missing would stop the household using the app.
- **Given up:** an opened frozen package shows no sign of being open in its date. A frozen package of a food with no frozen shelf life keeps its old date, which may read as overdue.
- **Affects:** D5, D6, B6.

## 2026-12-19: No storage locations
- **Decision:** packages are frozen or not, sealed or opened; there are no places such as pantry, fridge or spice drawer, and nothing moves on opening.
- **Alternatives:** Grocy's locations, with a default location per product and a move on opening.
- **Why:** after seeing the data. The fridge-after-opening part, the one that affects dates, is already covered by opened shelf lives.
- **Given up:** "where is it" answers. The author's Grocy uses 7 locations, with 40 transfers in a month and 64 products that move on opening (28 to the spice drawer, 19 to the fridge).
- **Affects:** PRD principles and section 7; C, D.

## 2026-12-19: Keep-stocked minimums can be a number of sealed packages (superseded by [a minimum is an amount](#2026-12-27-a-keep-stocked-minimum-is-an-amount))
- **Decision:** a keep-stocked minimum is either an amount in g/ml or a number of sealed packages; "one sealed spare" is the case of one.
- **Alternatives:** amount or one sealed spare only (the earlier B9); any number of packages, opened or not.
- **Why:** 101 of the author's 331 Grocy products have a minimum, nearly all counted in packages ("2 units", "1 bottle"), and 23 of them only count sealed ones (Grocy's "treat opened as out of stock"). Households think "two cans in the cupboard", not "800 g". Counting only sealed packages keeps the rule exact even though opened amounts are estimates.
- **Given up:** for a category mixing package sizes, "two sealed packages" can be two small ones.
- **Affects:** B9, G3.

## 2026-12-19: "Doesn't expire" is a date type; printed dates are quick to type
- **Decision:** foods can have the date type "doesn't expire", whose packages carry no date and never show in expiry lists. Typing a printed date takes digits only, and month-and-year means the end of that month.
- **Alternatives:** a far-future date (Grocy's 2999-12-31); making every package carry a date.
- **Why:** 54 of the author's 346 Grocy packages have no real expiry (spirits, salt, foil, dish soap), stored as 2999-12-31. A fake date is a silent workaround, against the strict principle. And the data showed the main date effort in Grocy was typing printed dates (4 of 5 purchases), not setting defaults, so the problem statement was corrected and entry speed made a requirement.
- **Given up:** a nullable package date that every expiry calculation must handle; a non-expiring food with a wrong date type gets no warnings.
- **Affects:** C1, C6, D1, D14, PRD problem and goal 3.

## 2026-12-19: Shelf life uses FoodKeeper's normal storage for each food (superseded by [no built-in table](#2026-12-28-there-is-no-built-in-shelf-life-table))
- **Decision:** the built-in table's sealed shelf life uses whichever of FoodKeeper's pantry or fridge times is the food's normal storage; opened uses the after-opening time.
- **Alternatives:** a pantry/fridge choice per food; always the shorter time.
- **Why:** simplicity: no storage locations, which the PRD left out.
- **Given up:** wrong for households that store a food differently (eggs on the counter vs in the fridge) until they override it.
- **Affects:** C2, C3.

## 2026-12-19: "Probably empty" packages wait for a scan-out or tap
- **Decision:** a package whose estimate reaches 0 stays "probably empty" until it is scanned out or tapped "used up". It never clears itself.
- **Alternatives:** clear automatically after some days; a one-tap "clear all probably empty".
- **Why:** scanning out is how drift gets fixed (D8); clearing packages silently would hide drift.
- **Given up:** probably-empty packages can pile up in the stock view if nobody scans them out.
- **Affects:** D10.

## By 2026-12-19: Stock is estimated, packages are facts
- **Decision:** cooking deducts amounts automatically, and scanning a package out removes it whatever amount was left on it. Nothing is weighed to keep stock right; a package can still be [corrected by hand](#2026-12-27-a-packages-amount-and-date-can-be-corrected-by-hand).
- **Alternatives:** weigh ingredients.
- **Why:** removes drift from untracked use without asking anyone to weigh anything.
- **Given up:** between scan-outs the total is only an estimate. Users keep a sealed spare of critical ingredients instead.
- **Affects:** D7, D8, D10, D11.
