# K. AI helpers (optional, suggestion-only)

Part of the [Gramstock product requirements](../../prd.md). Priority: **M** = must have at launch, **L** = later.

Rules for every AI feature:
- Off by default. The admin chooses a provider (local or hosted) and each household opts in.
- AI output is always a **suggestion** that the user accepts or dismisses. It never writes to stock, the plan or recipes by itself.
- Everything AI can suggest is also possible by hand.

| # | Requirement | P |
|---|---|---|
| K1 | **Balance my week:** suggest recipes (from the household's own recipes first, optionally new ones) that fill a person's gaps against their targets and guideline, using what's in stock | L |
| K2 | **Inventory helper:** point out likely drift ("rice has had no scan-out in 3 months"), suggest meals that use opened, overdue or expiring products, propose which categories an unknown product belongs in, and its shelf life. All shown as suggestions | L |
| K3 | **In-app help:** answer "how do I…" questions about the app, grounded in its own help pages | L |
| K4 | Suggest a FoodKeeper match or food group for foods the deterministic matching (C3, I3) couldn't place | L |
