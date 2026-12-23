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

Add "keep stocked" products and categories that are below their minimum amount or have fewer sealed packages than their minimum.

### G4. Manual entries
**M** · For: [Organiser], [Member]

Manual entries (a product or category with an optional amount, or free text).

### G5. Check off and put away
**M** · For: [Organiser], [Member]

Check off in the shop; at home, checked entries turn into stock packages in one step (size and date from defaults), or are scanned in.

### G6. Group by store area
**L** (re-check before building) · For: [Organiser], [Member]

Group by store area.

## Open questions
1. **When do ticked entries that weren't put away leave the list** (free text, a category): by themselves after a day, or only with "Clear ticked"?
2. **Does scanning a product in remove its entry from the list** without a tick? It fits journey 10, but G5 only covers putting away ticked entries.

[organiser]: ../../personas/generic/organiser.md
[member]: ../../personas/generic/member.md
[nutrition tracker]: ../../personas/generic/nutrition-tracker.md
[host]: ../../personas/generic/host.md
