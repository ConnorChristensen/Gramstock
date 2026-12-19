# Decisions: Stock and expiry

Packages, dates, shelf lives and keeping stocked ([C](../features/c-expiry-defaults/prd.md), [D](../features/d-stock/prd.md)). Part of the [decisions log](README.md). Newest first.

---

## 2026-12-19: No storage locations
- **Decision:** packages are frozen or not, sealed or opened; there are no places such as pantry, fridge or spice drawer, and nothing moves on opening.
- **Alternatives:** Grocy's locations, with a default location per product and a move on opening.
- **Why:** decided by the user after seeing the data. The fridge-after-opening part, the one that affects dates, is already covered by opened shelf lives.
- **Given up:** "where is it" answers. The author's Grocy uses 7 locations, with 40 transfers in a month and 64 products that move on opening (28 to the spice drawer, 19 to the fridge).
- **Affects:** PRD principles and section 7; C, D.

## 2026-12-19: Keep-stocked minimums can be a number of sealed packages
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

## 2026-12-19: Shelf life uses FoodKeeper's normal storage for each food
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
- **Decision:** cooking deducts amounts automatically, and scanning a package out removes it whatever amount was left on it. No manual amount corrections.
- **Alternatives:** weigh ingredients; correct package amounts by hand.
- **Why:** removes drift from untracked use without asking anyone to weigh anything.
- **Given up:** between scan-outs the total is only an estimate. Users keep a sealed spare of critical ingredients instead.
- **Affects:** D7, D8, D10, D11.
