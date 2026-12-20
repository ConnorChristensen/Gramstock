# D. Stock (amounts, packages and drift)

Part of the [Gramstock product requirements](../../prd.md). Priority: **M** = must have at launch, **L** = later.

| # | Requirement | P |
|---|---|---|
| D1 | Scan **in** with the phone camera: a package (or, for a multipack barcode, that many packages, B3) is added with its full size as the remaining amount, state **sealed**, frozen or not (the product's default, B6), and a date from C. A **loose product** (B4) has no package size, so its scan asks **how many g or ml** to add (one package of that amount) | M |
| D2 | Scan several products in a row without leaving the camera ("unpacking mode") | M |
| D3 | Unknown barcode: Open Food Facts lookup, then confirm the product (or attach the barcode to an existing product), optionally put it in categories (suggested from its Open Food Facts category and similar products; new ones created in place, B16), and confirm the package size and the shelf-life defaults (inherited from its categories where set), all asked once per barcode ever | M |
| D4 | A product's stock = the sum of its packages' remaining amounts, shown in g/ml (e.g. "Milk 1.3 L in 2 packages"). A **category's stock** = every product inside it, counted once even if a product sits in several of its sub-categories ("Chocolate: 350 g across 3 products") | M |
| D5 | **Open** a package (scan or tap): its date becomes the earlier of the current date and today + the opened shelf life | M |
| D6 | **Freeze / thaw** a package: freezing sets its date from the frozen shelf life; thawing sets it from the after-thawing shelf life | M |
| D7 | **Automatic deductions:** cooking (F8) subtracts amounts, taking from opened packages first, then the soonest-dated, and moving on to the next package when one runs out. Frozen packages are skipped unless no other stock is left. For a **category** ingredient, the same order applies across all packages of every product inside it. The app picks the products itself and **never asks which one was used**; they are listed with the other deductions (F8). Which product was used changes stock only, not the meal's nutrition (E1b) | M |
| D8 | **Scan out = package finished or binned:** removes that product's package that the deductions are currently drawing from (opened first, then soonest-dated) **whatever its remaining amount**, so the total drops to the sum of the packages left. *Example:* two 1 L milks (2 L); cooking used 700 ml (that package now has 300 ml left, the other 1000 ml), so the total shows 1.3 L. Scanning one milk out removes the 300 ml package, and the total shows 1 L | M |
| D9 | Scan out can optionally be marked "binned" (thrown away, not used up) for the waste overview | M |
| D10 | A package whose estimate reaches 0 stays listed as **"probably empty"** until it's scanned out. It doesn't count as stock for cooking or shopping, and it is the next package a scan-out removes | M |
| D11 | When a deduction needs more than the stock has, the shortfall is recorded (not negative stock) and the food is flagged "check stock" | M |
| D12 | **Cooked dishes in stock:** leftovers from cooking (F8) are a package in grams with the nutrition per 100 g the dish had **when it was cooked** (later recipe edits or stock changes don't alter it, E4), a date from the recipe's shelf life (default: a short "cooked food" use-by), and freeze/thaw like any package. Meals planned from leftovers deduct from it; it can be scanned or tapped out when finished | M |
| D13 | Stock view: frozen and not-frozen sections, amounts, overdue/expired badges, sealed/opened marks, per-package actions (open, freeze/thaw, used up, binned); add a loose product (with or without a barcode) with an amount | M |
| D14 | An "expiring soon / overdue / expired" list and an optional daily reminder | M |
| D15 | History of additions, deductions and scan-outs, with a **drift report** (how much each scan-out corrected) and a waste overview | L |
