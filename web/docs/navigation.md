# The app shell and navigation

Part of the [web docs](README.md). The shell (`web/`) draws the navigation and mounts the modules' screens at their addresses; it has no screens or words of its own (ERD section 10, rule 6; [principle 11](principles.md#11-the-same-words-everywhere)).

## The screens and their addresses
| Address | Screen | Module | Status | Doc |
|---|---|---|---|---|
| `/` | Redirects to the home screen: `/stock` now, `/today` once H is built | shell | Built | |
| `/today` | Today: meals, portions, what needs attention, scan | planner | Proposed | [today.md](screens/today.md) |
| `/stock` | Stock view, with Add packages | stock | Built, not reviewed | [stock.md](screens/stock.md) |
| `/scan` | Scan in, scan out, open | stock | Built, not reviewed | [scan.md](screens/scan.md) |
| `/foods` | The food list as a tree | catalog | Built, not reviewed | [foods.md](screens/foods.md) |
| `/foods/new`, `/foods/<id>` | The food form; `?barcode=` fills the first barcode | catalog | **Settled** | [food-form.md](screens/food-form.md) |
| `/recipes`, `/recipes/<id>`, `/recipes/new` | Recipe list, view, editor | recipes | Proposed | [recipes.md](screens/recipes.md) |
| `/plan` | The week planner | planner | Proposed | [plan.md](screens/plan.md) |
| `/shopping` | The shopping list | shopping | Proposed | [shopping.md](screens/shopping.md) |
| `/settings` | Household and personal settings | each module adds its section | Built (date order only), not reviewed | [settings.md](screens/settings.md) |
| `/setup`, `/sign-in`, `/welcome` | Certificate setup, sign-in, first run | host, identity | Proposed | [household.md](screens/household.md) |

A screen whose module isn't installed is not in the navigation and its address is not found. A pantry install (catalog + stock) shows Stock, Scan, Foods and Settings.

## The navigation bar
### Now
**Built, not reviewed.** One bar at the top of every screen, sticky, with the four destinations of the pantry slice (Stock, Scan, Foods, Settings), scrolling sideways if they don't fit. The current one is highlighted; `/foods/<id>` counts as Foods. Under it, a "not live" line when the live connection is down (J8).

### At full build
**Proposed.** Nine destinations no longer fit a top row. The web app is designed for a desk first ([principle 4](principles.md#4-desktop-first-still-works-on-a-phone)), so the side bar is the main layout and the bottom bar is its phone adaptation.

- **Wide screens (1024 px and up): a side bar** at the start edge listing every destination, Scan first. There is room, and a desk is where the web app is mostly used: the organiser builds the food list, the recipes and the plan there.
- **Phone (under 1024 px): a bar at the bottom with five places:** Today, Plan, **Scan** (in the middle, larger), Shopping, and **More**. More opens a sheet with Stock, Recipes, Foods and Settings. Scan is always one tap away from any screen (H3), because scanning happens with food in the other hand.
- The not-live line stays at the top of the content on both.

Why five on a phone: a bottom bar of more than five has targets too small to hit with a thumb. Today, Plan and Shopping are what everyone uses daily or weekly (H, F, G); Stock is reached from Today's "what needs attention" and from Scan; Recipes from Plan; Foods mostly by the organiser.

Rejected: a hamburger menu for everything (hides the daily jobs behind a tap); a top bar (out of thumb reach, and Grocy's long menu shows what happens when everything gets a top-level entry).

### Inside a screen
- **No links in a screen's header that the bar already gives** ([principle 1](principles.md#1-one-place-for-each-job)): no "Back to stock", no Settings link on the stock view. A screen reached from another (a food's form from its stock details) may offer one link back to where the person came from.
- **A floating button for the screen's main action** where the screen has one: Save on a form, Add on a list. It sits at the bottom end, above the phone's bottom bar.

## Gaps between this doc and the code
- The stock view's header repeats the Settings link and has a "New food" link; the food form has "Back to stock" in its header and after saving. Remove them when the navigation is next touched (principle 1).
- The bottom bar and the side bar are not built.

## Open questions
1. **Which five on the phone bar?** The proposal puts Stock under More. A household that only uses the pantry for months (before recipes and the plan exist) would want Stock in the bar; one option is that the bar shows the installed modules' screens in a fixed order of importance, so a pantry install gets Stock, Scan, Foods, Settings.
2. **Is Today the home screen for a member without nutrition?** H says it is the first screen everyone sees; for a pantry-only household Stock might be the better first screen.
