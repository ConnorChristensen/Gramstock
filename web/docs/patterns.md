# Shared controls and patterns

Part of the [web docs](README.md). Controls that appear on more than one screen behave the same everywhere, so a person learns each once. The components are shadcn/ui copies in the shared [`ui/`](../../ui/README.md) package ([decision](../../docs/decisions/architecture.md#2026-12-21-screens-use-shadcnui-from-a-shared-ui-package)); a pattern here that needs its own component gets it there, not in a module.

## Choosing a food
**Built, not reviewed** (in the stock view's Add package, the family tree's cards and the recipe editor).

One search box that lists matching foods as the person types, case and accents ignored (L12), at most 6 at a time with "N more: type more to narrow down". Each result shows its kind (product or category). The pickers decide what may be chosen:

| Where | Offers |
|---|---|
| Adding a package, scan entry | Products only (a package is always of a product) |
| Attaching an unknown barcode | Products only, and only those without a barcode can be chosen; all of them in a scrolling list, as [designed](<design/Desktop/Scan, add an unknown barcode.png>), not 6 at a time |
| A category card above a food | Categories only |
| A card inside a category, a recipe ingredient, a plan entry, keep-stocked, a shopping entry | Products and categories |

**Exact matches come first,** here and in every other box that is searched by typing: a result whose name, or whole label, is what was typed (case and accents ignored) is listed before those that only contain it, which keep their order. So typing "sauce" offers "Sauce" at the top, however many other names hold the word; the cut at 6 can't hide it.

### Create in place
**Settled** ([B16](../../docs/features/b-foods/prd.md#b16-categories-are-quick-to-make)).

When nothing matches, or the person wants a new one, the last row of the list is **"Create the category ‘…’"** (or product) with what was typed. Choosing it makes a new food right there, marked **New**, saved with the screen's Save. A category made in place takes its measure from the food it was made for, or, on a recipe's ingredient, from the unit chosen beside the amount (g until changed). Wherever a category can be created, one line says what a category does: recipes, keep-stocked and shopping can ask for "any of these", and food group, unit weight and density apply to everything inside. There is no separate category setup screen.

## Amounts
**Built, not reviewed.**

A number box with the unit named in its label ("Package size in grams"), `inputMode="decimal"`, reading the locale's decimal separator (ERD section 13, rule 3). Shown amounts go through `Intl`: g and ml become kg and L from 1000, except on the recipe screens, whose designs keep "1,500 g". Amounts are never typed in pieces: a food with an average unit weight shows about how many it is as a comment ("150 g, about 3", B7). Spoons appear where B7a is built: **Proposed:** a unit picker beside the number with g or ml, tsp and tbsp, showing what the choice comes to in g or ml under the box, as the shelf-life box shows days.

## Printed dates
**Built, not reviewed** (C6, [decision](../../docs/decisions/stock.md#2026-12-21-a-printed-date-is-typed-day-month-year-unless-the-household-changes-it)).

A box for the digits as printed, in the household's order, with separators allowed. Its hint names the format with an example; a fixed-height line under it says how the digits were read ("Read as 15 March 2027"), says nothing while digits are missing, and explains an impossible date, which blocks the button. Empty means the food's default shelf life; where there is none, the date is marked as required. A food that doesn't expire has no box. The line has a fixed height so the screen doesn't jump while typing.

## Shelf life
**Settled** ([C2 to C2b](../../docs/features/c-expiry-defaults/prd.md#c2-a-product-picks-its-shelf-life)): the [list and its editor](<design/Desktop/Shelf lives, with the editor.png>), [deleting one](<design/Desktop/Delete a shelf life that products use.png>) and the [field on a product's form](<design/Desktop/Food form, product from an unknown barcode.png>). Two things differ from the designs: [31 and 32](README.md#where-the-food-forms-designs-disagree-with-the-requirements).

A product picks a shelf life in a select searched by typing its name, with each one's values under it, and so does deleting one that is in use. The designs show a plain list.

The editor is a panel beside the list, and a modal on a phone, as other [details](#details-beside-or-over-the-list). The same boxes stand on a product's form for values of its own.

## Estimated dates
**Agreed, built** ([C11](../../docs/features/c-expiry-defaults/prd.md#c11-an-estimated-date-is-never-a-promise-that-food-is-safe)). It has no design.

A worked-out date has the word "estimated" with it ("12 March, estimated"), read out by a screen reader too, never only a colour or a symbol. In a narrow table column "est." will do. No badge or colour says that food in date is good: only overdue and expired have one.

The notice stands at the foot of the shelf-life editor, and on the settings page in a card of its own, "About food dates".

## Durations
**Built, not reviewed** ([decision](../../docs/decisions/foods.md#2026-12-22-shelf-lives-can-be-typed-in-months-or-years-and-are-saved-as-days-its-unit-is-now-saved-too)).

A number with an inline days / months / years switch. It comes back in the unit it was typed in ([decision](../../docs/decisions/stock.md#2026-12-28-a-shelf-lifes-lengths-keep-the-unit-they-were-typed-in)).

## Refusals
**Built, not reviewed** (ERD section 13, rule 1).

A refusal from the server arrives as a code; each module's `errors.ts` turns it into a sentence that says what happened and what to do ("That package is already open."). A refusal about one box appears under that box; any other appears in a red alert at the top of the form or under the action that caused it. A generic "Something went wrong. Try again." is only for codes the screen can't know.

## Notices
- **Changed elsewhere** (J8): an alert at the top of a form, "Someone changed this food since you opened it", with Reload. **Settled.**
- **Not live**: a line under the navigation. **Settled.**
- **Done**: after an action, a short line that names what was done ("2 packages of Test Milk 1 L added."), where the person is looking: in the scan log, at the top of the list. **Built, not reviewed.** Proposed: no toasts that disappear before they are read.
- **Saved**: after a change to a food is saved, its Save button shows a tick and "Saved" for a moment, and the form stays open ([decision](../../docs/decisions/foods.md#2026-12-23-a-saved-change-to-a-food-is-confirmed-in-the-save-button)). **Built, not reviewed.**
- **Partly saved**: when a form's write to one module succeeded and another failed, it says that the food itself is saved and that saving again finishes the rest. **Built, not reviewed.**

## Confirmations
**Built, not reviewed.**

Ask only before something the person can't easily take back, and say in one sentence what stays ("Packages still on the shelf, past days and cooks that used it stay as they are."). The confirm button names the action and the thing ("Yes, delete Test Milk 1 L"); the other says what not confirming does ("Keep it"). Frequent actions that can be corrected (scan out, open, tick off) are not confirmed. Browser dialogs (`alert`, `confirm`) are never used.

## Details beside or over the list
**Built, not reviewed** (stock view, and a recipe's ingredients, which open the food's form and its stock in two tabs).

A panel at the end edge on wide screens (1024 px and up), with the list staying where it was; a modal on a phone, with a close button labelled by the screen. The same component for stock details, a recipe's quick view and a shopping entry.

## Empty, loading and failed
**Built, not reviewed** (J2).

- **Loading:** grey skeleton rows in the shape of the content, and a hidden "Loading…" for screen readers.
- **Empty:** a dashed box with a title ("No foods yet"), one sentence on what would be here, and the button that adds the first one.
- **Nothing matches:** says so, with "Clear search and filter".
- **Failed:** a red alert ("Stock could not be loaded.") and Try again.

## Required and optional
**Settled.** A `*` on required boxes, "* Required" once at the top of the form, and no "optional" anywhere.
