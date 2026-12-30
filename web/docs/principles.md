# UI principles

The rules every screen follows. Part of the [web docs](README.md). They put the [product principles](../../docs/prd.md#4-product-principles) into screen terms; where one comes from a decision, it links to it. Marked **Settled** where the user decided it, otherwise **Built, not reviewed** (already followed by the code) or **Proposed**.

## The rules

### 1. One place for each job
**Built, not reviewed** (the expiry case was decided by the user).

Each thing a person does has **one screen that does it**. A second screen that shows the same information another way is not built; a filter, a sort or a link to the first screen is. *Example:* "what is expiring" is the stock view's status filters, not an expiry page ([decision](../../docs/decisions/stock.md#2026-12-22-expiry-is-a-filter-of-the-stock-view-not-a-screen-of-its-own)). A link that the navigation bar already gives (Settings, Back to stock) is not repeated on a screen ([decision](../../docs/decisions/product.md#2026-12-30-a-screen-has-no-links-that-only-repeat-the-navigation)). Before adding a screen, name the job it does that no existing screen does.

### 2. Nothing behind a hidden step
**Settled** ([B17](../../docs/features/b-foods/prd.md#b17-one-screen-creates-a-food), [decision](../../docs/decisions/foods.md#2026-12-19-a-food-is-set-up-on-one-screen-categories-are-optional-and-made-in-place)).

Everything about a thing is set on the screen that creates it. No setting appears only after a first save, and no "save and continue" step. Rarely needed fields are **folded** in place (`<details>`), never moved to another screen. This comes straight from the Grocy pain point: units and barcodes could only be added after the product existed.

### 3. One save for the whole screen
**Settled** (food form).

A form sends nothing until its one Save button, which floats at the bottom end of the screen so a thumb reaches it from anywhere in a long form. Exceptions are quick actions on facts that already exist (open a package, tick a shopping entry, scan out): they happen at once, because they are one tap each and are repeated many times a day.

### 4. Desktop first, still works on a phone
**Settled** ([decision](../../docs/decisions/product.md#2026-12-22-the-web-app-is-designed-for-a-desktop-browser-first-and-still-works-on-a-phone)).

Design for a desktop browser first (about 1280 px wide) and use the room: details beside the list, the week as columns, ingredients beside the steps. Then adapt each screen down to 360 px, where every job must still work: columns stack, side panels become modals or sheets ([navigation.md](navigation.md)). At phone width every tap target is at least 44 px high (`h-11`). **The jobs done with a phone in hand** (scan, ticking off the shopping list, today's meals) get the most care at phone width: one-handed, with the most frequent action within thumb reach, at the bottom or as a floating button. Phones are expected to be served best by the native app later (J10). On every screen the person types as little as possible, and the rest is filled in from defaults (product principle "good defaults over data entry").

### 5. Dense lists, details one tap down
**Built, not reviewed** (the stock view's layout was decided by the user, [decision](../../docs/decisions/stock.md#2026-12-21-the-stock-view-is-a-dense-table-details-open-in-a-side-panel-or-a-modal)).

A list of many things (stock, foods, recipes) is **one compact row per thing**, searchable and filterable, so a household with 300 foods finds one quickly. Details and the actions on them open **beside the list on a wide screen and in a modal on a phone**. Rows never expand in place: that moves the list under the reader's eyes.

### 6. Every box says what it changes
**Settled** (product principle).

Each field and setting has a one-line hint saying what it does, in the person's words, not the data model's ("What the date on the package means", not "date_type"). The multiplier on a template's page has none ([decision](../../docs/decisions/recipes.md#2026-12-25-what-a-templates-page-says-about-the-house)). Required boxes carry a `*` and the page says once that `*` means required; nothing says "optional". There are no generic custom fields.

### 7. Strict and loud, in place
**Built, not reviewed.**

A screen never guesses or quietly fixes what was typed. A problem is shown **next to the box it belongs to**, as soon as it can be known without being noisy (not while digits are still missing), and a summary at the top says that boxes are marked. A refusal from the server is shown in the person's language from its code ([patterns.md](patterns.md#refusals)). An impossible value blocks the button that would send it, and the box says why.

### 8. Live, never overwritten under the person
**Settled** ([J8](../../docs/features/j-onboarding-and-hosting/prd.md#j8-live-updates-on-every-screen)).

Lists update by themselves when anything changes in the household. A form being edited never changes under the person: it says the thing changed since it opened and offers a reload; saving the old version is refused. When the connection drops, a line under the navigation says the screen isn't live.

### 9. Never a blank screen
**Built, not reviewed** ([J2](../../docs/features/j-onboarding-and-hosting/prd.md#j2-helpful-empty-states)).

Loading shows grey placeholders in the shape of what is coming. An empty list says what would appear there and offers the action that fills it. A failed load says so and offers Try again.

### 10. Suggestions are filled in, then confirmed
**Settled** (D3, [product principle "your data is yours"](../../docs/prd.md#4-product-principles)).

What a source or an AI helper suggests lands in **ordinary boxes the person can change**, with a note above saying where it came from and how far to trust it. Nothing suggested is saved without the person pressing Save.

### 11. The same words everywhere
**Built, not reviewed** ([L1](../../docs/features/l-languages-and-regions/prd.md#l1-everything-can-be-translated)).

Every word comes from a module's messages; the shell has none of its own, so the navigation uses the screens' titles. The glossary words are used as the docs use them: *food*, *product*, *category*, *package*. A screen says "delete" where the data rule is "archive" ([decision](../../docs/decisions/foods.md#2026-12-22-deleting-a-food-archives-it-from-the-foods-own-screen-what-a-deleted-category-set-now-stops-applying)): the screen speaks the person's language, not the model's.

### 12. Works in every language and direction
**Settled** (ERD section 13).

Layout uses start and end, never left and right; icons that point mirror. Every screen is tried in the accented pseudo-locale (text 40 % longer) and the right-to-left one, and at phone width.

### 13. Nutrition stays out of sight until it's on
**Proposed**, from the product principle "nutrition is optional".

A person with nutrition off never sees kcal, targets or ranges, on any screen. Screens that show nutrition (food form, recipe view, plan, today) hide those parts, not grey them out.

### 14. Light or dark, as the device is set
**Settled** ([decision](../../docs/decisions/product.md#2026-12-23-light-or-dark-follows-the-devices-setting)).

Every screen works in both, and switches with the operating system's setting, at once and without a reload. There is no switch in the app. Colours come from the theme's names (`bg-background`, `text-muted-foreground`); a fixed colour is given its `dark:` partner.

## Settling the next UI question
When a screen question comes up that no doc answers, these are the tests the user's decisions so far have applied, in order:
1. **Does an existing screen already do this job?** Then add a filter, a sort or a link there (rule 1).
2. **Can it be done without leaving the screen the person is on?** Then fold it in place, or create in place (rule 2, [patterns.md](patterns.md#create-in-place)).
3. **Is it drawn more clearly than listed?** Relationships are: the family tree of cards beat a list of category chips ([decision](../../docs/decisions/foods.md#2026-12-22-categories-are-shown-as-cards-in-a-family-tree-on-the-food-form)).
4. **What did Grocy or Tandoor do, and did the user like it?** Keep what worked for the author (the dense stock table, consume by scan), avoid the [pain points](inspiration.md).
5. **Fewer controls wins.** If two layouts serve the job equally, choose the one with fewer screens, settings and buttons (contributing rule 6).

Then propose the answer to the user. Once decided, it goes into the design, and its reason into [decisions/](../../docs/decisions/README.md).
