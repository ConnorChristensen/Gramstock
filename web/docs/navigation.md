# The app shell and navigation

Part of the [web docs](README.md). The shell (`web/`) draws the navigation and mounts the modules' screens at their addresses; it has no screens or words of its own (ERD section 10, rule 6; [principle 11](principles.md#11-the-same-words-everywhere)).

## The screens and their addresses
| Address | Screen | Module | Built | Design |
|---|---|---|---|---|
| `/` | Redirects to Home, `/today` | shell | Yes | |
| `/today` | Home: today's meals and portions (left out without a planner), what needs attention (H) | none: the modules fill it ([`modules/today/`](../../modules/today/README.md)) | Yes, without shopping | [Home](<design/Desktop/Home.png>), [nothing planned](<design/Desktop/Home, nothing planned.png>), [on a phone](<design/Phone/Home.png>) |
| `/stock` | Stock view, with Add package; `?filter=expired`, `overdue` or `expiring_soon` opens it on that status, product by product | stock | Yes | [Stock](<design/Desktop/Stock, by smallest category (default).png>) |
| `/scan` | Scan in, scan out, open, bin; what was scanned in during the last hour (D16) | stock | Yes | [Scan](<design/Desktop/Scan.png>), [unknown barcode](<design/Desktop/Scan, add an unknown barcode.png>), [last hour's list](<design/Desktop/Scanned in, last hour (kitchen screen).png>) |
| `/foods` | The food list | catalog | Yes | [Foods list](<design/Desktop/Foods list.png>) |
| `/foods/new`, `/foods/<id>` | The food form; `?barcode=` fills the barcode | catalog | Yes | [Food form](<design/Desktop/Food form, product from an unknown barcode.png>) |
| `/foods/shelf-lives` | The shelf lives and their editor (C2b), opened from the food list; only with stock installed | catalog | No | [Shelf lives](<design/Desktop/Shelf lives, with the editor.png>), [on a phone](<design/Phone/Shelf lives.png>) |
| `/recipes`, `/recipes/<id>`, `/recipes/new`, `/recipes/new/empty`, `/recipes/new/ai`, `/recipes/<id>/edit`, `/recipes/import` | Recipe list, view, choosing how to start a new recipe, the empty editor, importing with AI (K7), editor, pasting a recipe; `/recipes/<id>/edit?meal=&date=`, from a planned meal's Cook, returns to that meal once the recipe is converted (E9a); `?filter=cookable` opens the list on "Cookable now" | recipes; `/recipes/new/ai` is ai's screen and then recipes' editor | Yes | [Recipes](<design/Desktop/Recipes.png>) |
| `/recipes/<id>/cook` | Cook mode (E11); `?make=` as above; `?meal=&date=`, a planned meal, is carried to Log a meal | recipes | Yes | [Gathering](<design/Desktop/Cook mode, gather the ingredients.png>), [the steps](<design/Desktop/Cook mode, cooking the steps.png>) |
| `/log` | Log a meal (F15, F8); `?recipe=` starts with one, `?template=` with a template, `?make=` is the batch in grams; `?meal=&date=` is the planned meal being cooked | recipes | Yes | [Just cooked](<design/Desktop/Log a meal, a recipe you just cooked.png>), [other foods](<design/Desktop/Log a meal, cooked with foods the recipe didn’t have.png>), [not planned](<design/Desktop/Log a meal, not planned.png>), [no recipe](<design/Desktop/Log a meal, not planned and no recipe.png>), [template](<design/Desktop/Log a meal, from a template.png>) ([8](README.md#when-a-design-and-the-requirements-disagree)) |
| `/recipes/templates/<id>` | A template's page (E12), opened from its name in the recipe list | recipes | Yes | [Template page](<design/Desktop/Template recipe, nutrition off.png>), [on a phone](<design/Phone/Template recipe, phone.png>) |
| `/recipes/templates/new`, `/recipes/templates/<id>/edit` | A template's editor (E12) | recipes | Yes | [Template editor](<design/Desktop/Template recipe editor.png>), [on a phone](<design/Phone/Template recipe editor, phone.png>) |
| `/plan` | The week planner; `?add=<recipe id>` or `?template=<template id>` opens it to plan that recipe or template, `?date=` on that day's week, `?meal=<meal id>` with that meal open | planner | Yes, without nutrition | [Week planner](<design/Desktop/Week planner, nutrition off.png>), [add panel](<design/Desktop/Week planner, add entry.png>), [on a phone](<design/Phone/Plan, one day at a time.png>) |
| `/shopping` | The shopping list: add, tick off, change, remove, clear ticked (G1, G4, G5) | shopping | Yes, without filling and putting away | [Shopping list](<design/Desktop/Shopping list, filling from the plan.png>) |
| `/settings` | Household and personal settings | each module adds its section | Household: name and time zone, members, invitations and their usual portions, meal slots, first day of the week, date order, scanner address. Personal: colour, password, product names | [Settings](<design/Desktop/Settings.png>) |
| `/join/<token>` | Joining by invitation, or choosing a new password (A1, A2); without the navigation | identity | Yes | [Join](<design/Desktop/Join by invitation.png>) |
| `/sign-in` | Signing in (A1), without the navigation; `?next=` is where to go afterwards. Every other screen but the one above leads here without a session | identity | Yes | [Sign in](<design/Desktop/Sign in.png>) |
| `/setup`, `/welcome` | Certificate setup, first run | host, identity | No | [Certificate setup](<design/Desktop/Certificate setup.png>), [first run](<design/Desktop/First run, 2 of 6.png>) |

A screen whose module isn't installed is not in the navigation and its address is not found. A pantry install (catalog + stock) shows Scan, Stock, Foods and Settings ([design](<design/Desktop/Stock, pantry-only install.png>)).

## The navigation
The designs show it; this section keeps the reasons.

- **Wide screens: a side bar** at the start edge with the household's name at the top, every destination (Scan first, then Log a meal, Home, Plan, Shopping, Stock, Recipes, Foods, Settings), and the signed-in person at the bottom. A desk is where the web app is mostly used ([principle 4](principles.md#4-desktop-first-still-works-on-a-phone)): the organiser builds the food list, the recipes and the plan there.
- **Phone: a bar at the bottom with five places:** Home, Plan, **Scan** (in the middle), Shopping and **More**, which opens a sheet with Log a meal, Stock, Recipes, Foods, Settings and sign out. Scan is one tap away from any screen (H3), because scanning happens with food in the other hand.
- **Not live:** a line at the top of the content when the live connection is down (J8).

Why five on a phone: a bottom bar of more than five has targets too small to hit with a thumb. Home, Plan and Shopping are what everyone uses daily or weekly (H, F, G); Stock is reached from Home's "Needs attention" and from Scan; Recipes from Plan; Foods mostly by the organiser.

Rejected: a hamburger menu for everything (hides the daily jobs behind a tap); a top bar (out of thumb reach, and Grocy's long menu shows what happens when everything gets a top-level entry).

### Inside a screen
- **No links that only repeat the bar** ([principle 1](principles.md#1-one-place-for-each-job), [decision](../../docs/decisions/product.md#2026-12-30-a-screen-has-no-links-that-only-repeat-the-navigation)): no "Back to stock", no "Open the week plan" on Home. A link that takes something along is kept: an expired food on Home opens Stock on that filter. A screen reached from another (a food's form from its stock details) may offer one link back to where the person came from.
- **A floating button for the screen's main action** where the screen has one: Save on a form, Add on a list. It sits at the bottom end, above the phone's bottom bar.
