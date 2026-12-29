# H. Today: data model

Part of the [Gramstock ERD](../../erd.md). Requirements: [prd.md](prd.md). Module: none. The screen is [`modules/today/ui`](../../../modules/today/ui/README.md), a package of screens only.

Today has **no tables**. It is a screen the UI composes from other modules' APIs, and it shows only the parts whose modules are installed.

| Part | From |
|---|---|
| Today's meals, each person's portion, "cooked" (H1) | planner (entries, portions); recipes (cook) |
| Expiring soon, overdue, expired, opened to use up (H2) | stock packages with dates and date types |
| "Check stock" messages (H2, D11) | stock shortfalls; recipes for the cook's recipe and date |
| What can I cook now (H2) | recipes, cookable now |
| One tap to scan (H3) | catalog barcode lookup, then stock |

A household running only catalog + stock sees an expiry home screen; one running only catalog + nutrition + planner sees meals and portions. So the screen belongs to no module: it draws the date and "Needs attention", and the shell puts each module's part into it.
