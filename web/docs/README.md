# web/docs/

How the screens of the reference web app look and behave, and why. The [PRD](../../docs/prd.md) and the feature PRDs say **what** a person can do; **the designs** in [design/](design/) show **where on screen they do it, in what order, with which controls and in which words**. Read them before building or changing a screen: a screen that differs from its design is a bug or a design change, as anywhere else ([contributing](../../docs/contributing/README.md)).

The screens themselves live in the modules' `ui/` packages (ERD section 10, rule 6); `web/` only mounts them. The designs cover all of them in one place, because a person meets them as one app, not as modules.

## The designs
The product owner draws the screens in Claude Design (decided by the user, [decision](../../docs/decisions/product.md#2026-12-23-screens-are-designed-in-claude-design-and-kept-as-pictures-in-webdocsdesign)). **Every design is settled:** build what it shows, and ask before going beyond it or changing it.

- **[design/](design/)** holds a PNG of each design, committed, one folder per group. A file's name is the design's title.
- **The source** is the owner's Claude Design project "Gramstock" (artifact `84164a18-19cb-4842-a7c7-18c3f8eaa931`), which only the owner can open. Its `project/*.dc.html` files are the same designs as HTML; `project/canvas.json` gives each file's title, so `Main.dc.html` is "Stock, by smallest category (default)". An agent working for the owner may download them into `design/html/`, which git ignores: the text and the markup are quicker to read exactly than a picture. They are never committed; the PNGs are the record.
- **Changing a design** is done by the owner in Claude Design, followed by a fresh PNG here. An agent proposes changes; it doesn't edit the designs unless asked.

| Folder | What it shows |
|---|---|
| [Desktop](design/Desktop/) | The main layout at 1280 px: Home, Stock (by category, top categories, all products, one product, adding a package), Scan and the kitchen screen, Recipe (nutrition on and off), Cook mode, the week planner (nutrition on and off, one person, adding an entry), the shopping list |
| [Phone](design/Phone/) | The same jobs at 360 px: Home, the More sheet, Stock and its details as a modal, Scan (and the camera failing), Recipe and its editor, Cook mode, Plan a day at a time, Shopping in a shop |
| [Recipes, foods and lists](design/Recipes,%20foods%20and%20lists/) | Recipes, the recipe editor with an error and a stale form, the cook confirmation, the food list, the food form (a product from an unknown barcode, a category with the picker open), delete, putting shopping away |
| [Template recipes](design/Template%20recipes/) | The template editor, adding a template to the plan, logging a meal from a template, each on desktop and phone |
| [Setup and settings](design/Setup%20and%20settings/) | Certificate setup, first run, sign-in, joining by invitation, settings (household and personal) |
| [States, RTL and dark](design/States,%20RTL%20and%20dark/) | Loading, empty, failed, not live, a pantry-only install, right to left and dark, shown on Stock and Home |

### Reading a design
- **The words are the wording.** Titles, hints, buttons and notices in a design are the English messages to use.
- **The household is made up.** "Maple Street", Alex, Sam, the brands and every amount, date and nutrient value are sample data to show the layout, not facts about any food.
- **One state per picture.** Where a design shows one example (one error, one stale form), the same treatment applies to every case like it.
- **A screen with no design** isn't designed yet: propose one to the owner before building it.

### When a design and the requirements disagree
The PRDs decide what Gramstock does; the designs decide how it looks. A design that shows something no requirement describes, or that contradicts one, is a question for the owner before it is built. The answer changes the PRD or the design, and is recorded in [decisions/](../../docs/decisions/README.md). Known disagreements:

1. **Username, not email.** Sign-in and joining ask for a username; A1 and A2 say email.
2. **Template recipes** (a meal made of parts the app fills from stock) have no requirement.
3. **"Log a meal"** on Home, and logging from a template, record unplanned eating, which PRD section 7 puts out of scope.
4. **Ingredients belong to steps** in the recipe editor; E1 and the recipes ERD give a recipe one ingredient list.
5. **Cook mode** (gather the ingredients, then cook step by step) has no requirement.
6. **Stock grouped by category,** with Broader and More detail and "by smallest category" as the default; the [stock view decision](../../docs/decisions/stock.md#2026-12-21-the-stock-view-is-a-dense-table-with-a-row-per-food-details-open-in-a-side-panel-or-a-modal) gives one row per food.
7. **The kitchen screen** ("Scanned in, last hour", from any device) has no requirement.
8. **Settings:** each person's product name format (`{name}`, `{amount}`, `{brand}`) and colour have no requirement.
9. **Who sees nutrition:** settings say others see yours only if they track nutrition too; A4 says every household member sees it by default.

## Other files
| File | What it covers |
|---|---|
| [principles.md](principles.md) | The rules every screen follows, and how to settle the next UI question |
| [inspiration.md](inspiration.md) | What the screens take from Grocy and Tandoor, what they leave, and why |
| [navigation.md](navigation.md) | The app shell: the screens, their addresses, the side bar and the phone's bottom bar |
| [patterns.md](patterns.md) | Controls shared between screens: pickers that create in place, amounts, printed dates, refusals, notices, confirmations, empty and loading states |

These files carry status marks for their rules: **Settled** (decided by the user: build as written), **Built, not reviewed** (in the code, not confirmed: don't build more on it without asking) and **Proposed** (ask before building). Where one of them and a design disagree, the design wins and the file is corrected.

## Keeping these docs true
- **A rule shared by several screens goes in [principles.md](principles.md) or [patterns.md](patterns.md)**, not repeated per screen.
- **Requirements stay in the feature PRDs.** A UI idea that changes what a person can do is a PRD change first.
- **Reasons for UI decisions go in [docs/decisions/](../../docs/decisions/README.md)** like any other decision.
- The writing rules are the project's ([docs.md](../../docs/contributing/docs.md)): plain, British English, no em dashes, under about 300 lines a file.
