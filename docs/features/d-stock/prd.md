# D. Stock (amounts, packages and drift)

Part of the [Gramstock product requirements](../../prd.md). Priority: **M** = must have at launch, **L** = later, and [re-checked before building](../../contributing/docs.md#requirements). **For** names the [personas](../../personas/README.md) a requirement serves.

## Who it's for
Everyone who handles food: the [organiser] unpacking the shopping, and [members][member] opening, freezing and scanning out packages. Scan-outs by members are what keep the stock right (D8).

## Requirements

### D1. Scan in
**M** · For: [Organiser], [Member]

Scan **in** with the phone camera: one package is added with its full size, the product's package size (B3), as the remaining amount, state **sealed**, frozen or not (the product's default, C2), and a date from C. **A scan that needs nothing typed adds at once,** with no box and no button: the date is the default shelf life, or none for a food that doesn't expire. It asks only where it must: a **loose product** (B4) has no package size, so its scan asks **how many g or ml** to add (one package of that amount), and a food that expires (C1) but has no sealed shelf life (C2) asks for the date on the package.

### D2. Unpacking mode
**M** · For: [Organiser], [Member]

Scan several products in a row without leaving the camera ("unpacking mode").

### D3. Unknown barcodes
**M** · For: [Organiser]

Unknown barcode: **create a new product**, offered first: an Open Food Facts lookup, then confirm the product, put it in categories if wanted (suggested from its Open Food Facts category and similar products; new ones created in place, B16), pick its shelf life (C2, suggested, C2a), and confirm the package size, all asked once per barcode ever. **Or add it to a product that has no barcode yet,** found by name or brand; one that has a barcode is shown and can't be chosen (B3). The next scan then adds a package as for any known barcode. **After a new product from a barcode that was being scanned in is saved, the scan screen comes back and scans it in** (D1), so unpacking carries on.

### D4. Stock totals
**M** · For: [Organiser], [Member]

A product's stock = the sum of its packages' remaining amounts, shown in g/ml (e.g. "Milk 1.3 L in 2 packages"). A **category's stock** = every product inside it, counted once even if a product sits in several of its sub-categories ("Chocolate: 350 g across 3 products"). A product measured the other way from the category (ml in a category in g) is converted with the density that applies to it (B8), 1 g/ml where none is set (B8a).

### D5. Open a package
**M** · For: [Organiser], [Member]

**Open** a package (scan or tap): its date becomes the earlier of the current date and today + the opened shelf life.

### D6. Freeze and thaw
**M** · For: [Organiser], [Member]

**Freeze / thaw** a package: freezing sets its date from the frozen shelf life; thawing sets it from the after-thawing shelf life.

### D7. Automatic deductions
**M** · For: [Organiser]

Cooking (F8) subtracts amounts, taking from opened packages first, then the soonest-dated, and moving on to the next package when one runs out. A sealed package that is left with some in it is **opened** (D5). Frozen packages are skipped unless no other stock in date is left. For a **category** ingredient, the same order applies across all packages of every product inside it. The app picks the packages itself. Where more than one product in stock fits a category, logging the cook asks which was used (F8), and the deductions come from that product's packages. Packages past their date come last, and only with the person's yes (D7a).

### D7a. Ask before using food past its date
**M** · For: [Organiser], [Member]

**Deductions (D7) take packages past their date, overdue or expired (C1), last of all,** after every other package of the food, frozen ones included. If the packages still in date cover the batch, nothing is asked: opening another can from the pantry is no problem.

**If they don't, the recipe relies on food past its date, and the app asks before cooking starts,** while there is still time to go to the shop: for each such package it would need, whether to use it. The question names the food, the date and which kind of date it is. It has no answer filled in, and the answer is not remembered for the next cook.

- **Use it:** it is deducted with the rest.
- **Don't use it:** it stays in stock as it was and doesn't count for this cook. What is then missing is shown as short (E8), and is a shortfall (D11) if the dish is cooked anyway.

*Example:* a recipe needs 400 g of tomatoes. With one can past its date and one in date, the one in date is used and nothing is asked. With only the old can, the app asks.

The question comes on "Start cooking", or on "Cooked" when cook mode is skipped. The confirmation (F8) asks only about a package not asked about yet, as when the batch was made bigger ([decision](../../decisions/stock.md#2026-12-24-food-past-its-date-is-a-last-resort-and-the-person-is-asked-before-cooking)).

### D8. Scan out
**M** · For: [Organiser], [Member]

**Scan out = package finished or binned:** removes that product's package that the deductions are currently drawing from (opened first, then soonest-dated, past its date or not) **whatever its remaining amount**, so the total drops to the sum of the packages left. *Example:* two 1 L milks (2 L); cooking used 700 ml (that package now has 300 ml left, the other 1000 ml), so the total shows 1.3 L. Scanning one milk out removes the 300 ml package, and the total shows 1 L.

### D9. Binned
**M** · For: [Organiser], [Member]

Scan out can optionally be marked "binned" (thrown away, not used up) for the waste overview. **Recorded from launch, shown later:** nothing reports binned packages until the waste overview (D15) is built, so its history is complete from the first day.

### D10. Probably empty
**M** · For: [Organiser], [Member]

A package whose estimate reaches 0 stays listed as **"probably empty"** until it's scanned out. It doesn't count as stock for cooking or shopping, and it is the next package a scan-out removes.

### D11. Shortfalls
**M** · For: [Organiser]

When a deduction needs more than the stock has, the shortfall is recorded (not negative stock) and the food is flagged "check stock": a message on Today (H2) says which recipe, cooked on which date, tried to take more than there was. Being short is shown before cooking too, on the recipe (E8).

### D12. Cooked dishes in stock
**M** · For: [Organiser], [Member], [Nutrition tracker]

Leftovers from cooking (F8) are a package in grams with the nutrition per 100 g the dish had **when it was cooked** (later recipe edits or stock changes don't alter it, E4), a date from the dish's shelf life (E5a), typed where it has none, and freeze/thaw like any package. Meals planned from leftovers deduct from it; it can be scanned or tapped out when finished.

### D13. Stock view
**M** · For: [Organiser], [Member]

Stock view: a table of what is in stock, **grouped by category at a level the person chooses.** By default each product counts under the categories it is directly in. **Broader** replaces each category with its parents, one level at a time, up to the household's top categories (a category with no parent stays as it is); **More detail** goes back down, as far as one row per product, which also shows its size and brand. The chosen level is remembered in that browser, so leaving the view and coming back keeps it. A product in no category is always its own row. A product in two categories shown at the same level counts in each, and the view says so. A category row that does not hold everything in stock inside its category is named "(other)". Each row shows its amount (D4), its next date (marked when it is estimated, C11), "some frozen" when any of its packages is frozen, and the worst status among its packages (overdue/expired badges, D14). Choosing a category row lists its products, worst first; choosing a product lists its packages with their sealed/opened and frozen marks, dates and actions (open, freeze/thaw, used up, binned). Search by food name or brand. Add a package by hand, including a loose product (with or without a barcode) with an amount.

### D14. Expiry list and reminder
**M** · For: [Organiser], [Member]

Expiring soon, overdue and expired packages are found with the status filters of the stock view (D13), which count each; there is no separate list. **Expiring soon starts a number of days before a package's date,** which the household sets in its settings, from 0 (only on the day itself) to 365, and 7 until it is changed. Only an organiser changes this and the household's order of typed dates (C6). Plus an optional daily reminder.

### D16. What was just scanned in
**M** · For: [Organiser], [Member]

The scan screen shows **every package scanned in during the last hour from any device** in the household, this one included, newest first, with how long ago each was and how many packages were added. It updates by itself (J8), so a screen in the kitchen shows what others are unpacking with their phones. An unknown barcode scanned in shows as "not in stock yet", with the way to add it as a food (D3); it leaves the list as soon as a product has that barcode. **Undo** on a package takes a wrong scan back: the package leaves stock without counting as used up or binned. A package that has been opened, frozen, drawn from or removed since can't be undone.

### D17. Scan with a scanner app on the phone
**M** · For: [Organiser], [Member]

A barcode scanner app on a phone (tried with Binary Eye) can send each scan to Gramstock, which acts on it **once**, however many screens are open. It acts in the **scan mode** chosen last on any screen: **Purchase** (scan in, D1), **Consume** (scan out, D8), **Open** (D5) or **Bin** (D9). The mode is chosen on the scan screen, so a desktop can set it while someone scans with a phone. A scan screen starts in Purchase when it opens. Every open one shows the current mode. Scan out, open and bin happen at once, with no scan screen needed. A scan-in also happens at once, unless it needs something typed (D1); then it waits until someone types it on a scan screen, or skips it. Unknown barcodes are handled as in D3 and D16. Scan screens show what each phone scan did.

**The app sends to the household's scanner address,** which has a secret key in it, since it can't sign in. There is one for the whole household. An organiser makes it in the household settings, where it is shown once; making a new one ends the old. The key only sends scans: it reads nothing and can't change the mode. A phone scan is recorded without a person ([decision](../../decisions/stock.md#2026-12-31-the-phone-scanner-app-has-one-secret-address-for-the-household)).

### D18. Correct a package by hand
**M** · For: [Organiser], [Member]

A package's **amount left** and its **date** can be typed in where its details are (D13). Both change that package only. The amount is above zero and, for a product with a package size, no more than it, **as the product has it now**: the package takes that size, so a size that was typed wrong is put right on the product. **Sealed, full packages of the old size then take the new one by themselves**; opened ones keep what was in them, and can be typed up to the new size; **nothing left is a scan-out or tap** (D8), not an amount. Typing less than a full sealed package holds **opens it** (D5), which the form says before saving. A **loose product**'s package takes any amount, which becomes its full size. The date is typed as printed (C6) and counts as printed; a food that doesn't expire has none to change. Correcting is for when the estimate or a default date is wrong; scanning out stays the everyday way stock is kept right.

### D15. History and drift report
**L** (re-check before building) · For: [Organiser]

History of additions, deductions and scan-outs, with a **drift report** (how much each scan-out corrected) and a waste overview.

## Open questions
1. **Should a scan screen opening reset the shared mode (D17)?** It opens in Purchase, so someone opening or reloading it, even only to watch what is being scanned in (D16), while another person is binning with their phone changes what that phone's next scan does.

[organiser]: ../../personas/generic/organiser.md
[member]: ../../personas/generic/member.md
[nutrition tracker]: ../../personas/generic/nutrition-tracker.md
[host]: ../../personas/generic/host.md
