# The stock view

**Status: Built, not reviewed.** The table with details beside or over it, and dropping the expiry page, were decided by the user ([table](../../../docs/decisions/stock.md#2026-12-21-the-stock-view-is-a-dense-table-with-a-row-per-food-details-open-in-a-side-panel-or-a-modal), [expiry](../../../docs/decisions/stock.md#2026-12-22-expiry-is-a-filter-of-the-stock-view-not-a-screen-of-its-own)). Part of the [web docs](../README.md).

**Serves:** D1 (by hand), D4, D5, D6, D8, D9, D10, D13, D14, B4, C6. **Address:** `/stock`. **Module:** stock, reading names from the catalog.

## Who uses it, and when
Everyone: the [organiser] checking what's there before planning or shopping, a [member] opening or finishing something without a barcode to hand, anyone answering "what needs using up". Mostly on a phone, standing in the kitchen.

## Layout
1. **Title** "Stock" and **Add packages**.
2. **Search** ("Search foods…", case and accents ignored) and **status filters**: All, Expiring soon, Overdue, Expired, each with its count. This is the only place expiry is listed ([principle 1](../principles.md#1-one-place-for-each-job)).
3. **Two sections:** "In the cupboard and fridge" and "In the freezer", each a table with one row per food:
   - **Food**, with "2 open" when packages are open;
   - **Amount**, the total in g/ml (kg and L from 1000);
   - **Next date**, the earliest, with "in 5 days" on wide screens only.
   The row's start edge and tint show its worst package: red expired, amber overdue, yellow expiring soon. Columns sort by name or by next date.
4. **Details** of the chosen food: in a panel at the end edge on a wide screen, in a modal on a phone ([pattern](../patterns.md#details-beside-or-over-the-list)). "1.3 L in 2 packages", then every package, frozen or not: Sealed or Opened, Frozen, "750 ml of 1 L", what its date means and the date ("Use by 15 Mar"), its status badge, and its actions: **Open, Freeze or Thaw, Used up, Binned**. A package whose estimate reached zero says "Probably empty" (D10). "Edit this food" goes to its form.
5. Empty: "Nothing in stock yet" with what would appear. No match: "No foods match" with "Clear search and filter".

### Adding packages by hand
A dialog from **Add packages**: find a product ([picker](../patterns.md#choosing-a-food), products only), then the **number of packages** ("Each package is 1 L") and the **date on the package** ([printed date](../patterns.md#printed-dates)); a loose product asks for the amount instead. Add, then a line naming what was added.

## Behaviour
- Actions happen at once, with no confirmation, and send a movement ID, so a double tap does nothing twice. A refusal appears under the package.
- The list updates live when anything changes elsewhere (J8).
- One catalog call for every name; what a date means is read only for the food whose details are open.

## Proposed additions
- **Categories in search (D4).** Typing a category's name ("Chocolate") also shows a row for the category with its total across every product inside it, each counted once ("350 g across 3 products"); choosing it lists those products. No category rows otherwise: the table stays one row per product.
- **"Check stock" (D11)** as a badge on a row whose deduction fell short, and a filter beside Expired. Scanning the food out or adding a package clears it.
- **"Below minimum" (B9)** as a filter, as in Grocy's stock overview, for keep-stocked foods under their minimum, with "Add to shopping" in the details.
- **Leftovers (D12)** as ordinary rows with a "Cooked" mark and the date they were cooked.
- **The daily reminder (D14)** opens this view with the Expiring soon filter on.

## Why
- Grocy's dense table with search, filters and coloured rows works for the author's 300+ products ([inspiration](../inspiration.md#grocy)).
- Actions belong to a package, not a food, so they sit one tap down; a row of buttons on every row is noise on a phone.
- The details open beside the list rather than expanding a row, so the list doesn't move under the reader's eyes.

## Gaps between this doc and the code
- The header also has **New food** and **Settings** links, which the navigation already gives ([navigation](../navigation.md#inside-a-screen)). Remove them.
- The whole list is drawn at once; a household with thousands of foods will need paging or a virtual list.

## Open questions
1. **Should Add packages stay** now that the scan screen takes a typed barcode? It covers products without a barcode (loose bananas, home-made jam), so the proposal is to keep it.
2. **Is "Binned" a separate action or a tick on "Used up"?** The scan screen uses a tick ("Thrown away, not used up"); the details use two buttons. One way for both would be simpler.

[organiser]: ../../../docs/personas/generic/organiser.md
[member]: ../../../docs/personas/generic/member.md
