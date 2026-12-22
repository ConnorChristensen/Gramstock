# web/docs/

What the screens of the reference web app do, how each one is laid out, and why. The [PRD](../../docs/prd.md) and the feature PRDs say **what** a person can do; these docs say **where on screen they do it, in what order, and with which controls**. Read them before building or changing a screen: a screen that does something these docs don't describe is a bug or a missing doc change, as anywhere else ([contributing](../../docs/contributing/README.md)).

The screens themselves live in the modules' `ui/` packages (ERD section 10, rule 6); `web/` only mounts them. These docs cover all of them in one place, because a person meets them as one app, not as modules.

## Why this folder exists
Requirements alone left too much to whoever built a screen, and some screens came out redundant (an expiry page that repeated the stock view's filters, a Settings link on the stock view beside the same link in the navigation) or not as the product owner pictured them. Changing a doc is cheaper than changing a screen, so screens are designed here first and iterated on as text (decided by the user, [decision](../../docs/decisions/product.md#2026-12-22-screens-are-designed-in-webdocs-before-they-are-built)).

## How to read the status marks
Every screen and every major section carries one:

| Mark | Means | What an agent does |
|---|---|---|
| **Settled** | Decided by the user, usually after trying it | Build it as written; propose changes, don't make them |
| **Built, not reviewed** | In the code, designed by an agent; the user hasn't confirmed it | Treat it as a proposal that happens to exist. Don't build more on top of it without asking |
| **Proposed** | Neither built nor decided | Discuss and change freely; ask before building |

So far only the **food form** and its **family tree of categories** are settled. Everything else is built-not-reviewed or proposed.

## Contents
| File | What it covers |
|---|---|
| [principles.md](principles.md) | The rules every screen follows, and how to settle the next UI question |
| [inspiration.md](inspiration.md) | What the screens take from Grocy and Tandoor, what they leave, and why |
| [navigation.md](navigation.md) | The app shell: the screens, their addresses, the navigation bar, phone and wide layouts |
| [patterns.md](patterns.md) | Controls shared between screens: pickers that create in place, amounts, printed dates, refusals, notices, confirmations, empty and loading states |
| [screens/food-form.md](screens/food-form.md) | **Settled.** The new-food and edit-food screen, including a new food from an unknown barcode |
| [screens/food-tree.md](screens/food-tree.md) | **Settled.** The family tree of cards on the food form: how categories and products are joined |
| [screens/foods.md](screens/foods.md) | Browsing the food list |
| [screens/stock.md](screens/stock.md) | The stock view and adding packages by hand |
| [screens/scan.md](screens/scan.md) | The scan screen: scan in, scan out, open |
| [screens/settings.md](screens/settings.md) | Household and personal settings |
| [screens/today.md](screens/today.md) | The home screen (H) |
| [screens/recipes.md](screens/recipes.md) | Recipe list, recipe view, recipe editor, cooking (E, F8) |
| [screens/plan.md](screens/plan.md) | The week planner (F) |
| [screens/shopping.md](screens/shopping.md) | The shopping list and putting shopping away (G) |
| [screens/household.md](screens/household.md) | First run, sign-in, members, targets (A, I, J1, J9) |

Each screen file has the same parts: its status, the requirements it serves, who uses it and when, the layout, the behaviour, why, what was rejected, the gaps between the doc and the code, and open questions.

## Keeping these docs true
- **A screen change starts here.** Change the screen's file, ask the user if it isn't settled, then build. The commit that builds it names the file it follows.
- **A rule shared by several screens goes in [principles.md](principles.md) or [patterns.md](patterns.md)** and is linked from the screens, not repeated.
- **Requirements stay in the feature PRDs.** These docs cite them by ID (D13, B17) and never restate or change them; a UI idea that changes what a person can do is a PRD change first.
- **Reasons for UI decisions go in [docs/decisions/](../../docs/decisions/README.md)** like any other decision; a screen file links to them and keeps a one-line reason.
- The writing rules are the project's ([docs.md](../../docs/contributing/docs.md)): plain, British English, no em dashes, under about 300 lines a file.
