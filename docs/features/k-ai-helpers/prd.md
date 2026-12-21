# K. AI helpers (optional, suggestion-only)

Part of the [Gramstock product requirements](../../prd.md). Priority: **M** = must have at launch, **L** = later, and [re-checked before building](../../contributing/docs.md#requirements). **For** names the [personas](../../personas/README.md) a requirement serves.

Rules for every AI feature:
- Off by default. The host chooses a provider (local or hosted) and the household turns it on.
- AI output is always a **suggestion** that the user accepts or dismisses. It never writes to stock, the plan or recipes by itself.
- Everything AI can suggest is also possible by hand.

## Who it's for
Optional extras, mostly for the [organiser]: planning, stock upkeep and matching foods. [Nutrition trackers][nutrition tracker] benefit from balancing the week. The [host] chooses whether an AI provider is available at all.

## Requirements

### K1. Balance my week
**L** (re-check before building) · For: [Organiser], [Nutrition tracker]

Suggest recipes (from the household's own recipes first, optionally new ones) that fill a person's gaps against their targets and guideline, using what's in stock.

### K2. Inventory helper
**L** (re-check before building) · For: [Organiser]

Point out likely drift ("rice has had no scan-out in 3 months"), suggest meals that use opened, overdue or expiring products, propose which categories an unknown product belongs in, and its shelf life. All shown as suggestions.

### K3. In-app help
**L** (re-check before building) · For: [Organiser], [Member]

Answer "how do I…" questions about the app, grounded in its own help pages.

### K4. Suggest a match
**L** (re-check before building) · For: [Organiser]

Suggest a FoodKeeper match or food group for foods the deterministic matching (C3, I3) couldn't place.

[organiser]: ../../personas/generic/organiser.md
[member]: ../../personas/generic/member.md
[nutrition tracker]: ../../personas/generic/nutrition-tracker.md
[host]: ../../personas/generic/host.md
