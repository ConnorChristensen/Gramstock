# G. Shopping

Part of the [Gramstock product requirements](../../prd.md). Priority: **M** = must have at launch, **L** = later, and [re-checked before building](../../contributing/docs.md#requirements). **For** names the [personas](../../personas/README.md) a requirement serves.

## Who it's for
The [organiser] builds the list from the plan and keep-stocked rules; anyone, often a [member], ticks it off in the shop and puts it away.

## Requirements

### G1. One shared list
**M** · For: [Organiser], [Member]

One household list, shared live between members' phones (as every screen is, J8).

### G2. Add from the plan
**M** · For: [Organiser]

Add from the plan: the **amount** each food is short for the week's planned meals (needed − in stock), shown with how many packages that is ("need 600 ml → 1 × 1 L"). Category needs stay generic on the list ("Chocolate, any: 200 g"), with the household's usual products suggested.

### G3. Add keep-stocked shortfalls
**M** · For: [Organiser]

Add "keep stocked" categories that are below their minimum amount.

### G4. Manual entries
**M** · For: [Organiser], [Member]

Manual entries (a product or category with an optional amount, or free text).

### G5. Check off and put away
**M** · For: [Organiser], [Member]

Check off in the shop; at home, checked entries turn into stock packages in one step (size and date from defaults), or are scanned in. A ticked entry that isn't put away (free text, a category) stays until "Clear ticked". Scanning a product in ticks and removes nothing ([decision](../../decisions/stock.md#2026-12-30-ticked-entries-leave-the-shopping-list-only-when-a-person-says-so)).

### G6. Group by store area
**L** (re-check before building) · For: [Organiser], [Member]

Group by store area.

[organiser]: ../../personas/generic/organiser.md
[member]: ../../personas/generic/member.md
[nutrition tracker]: ../../personas/generic/nutrition-tracker.md
[host]: ../../personas/generic/host.md
