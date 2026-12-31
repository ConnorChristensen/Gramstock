# e2e

End-to-end tests (ERD section 13, rule 8): [Playwright](https://playwright.dev) drives a browser against the real host and the real web app, so a screen, its messages, the HTTP API and the modules are tested together.

```sh
bun install
cd e2e && node node_modules/.bin/playwright install chromium   # once, and again after Playwright is upgraded
bun run test:e2e                                               # from the repository root
```

| File | What it does |
|---|---|
| `playwright.config.ts` | Starts the host (development mode, an empty in-memory database, port 3100) and a production build of the web app (port 3101), then runs every test in five projects: `en`, `nl`, `en-XA` (accented, 40 % longer), `en-XB` (right to left) and `phone` (a Pixel 7, where details open in a modal) |
| `stub/second-web.ts` | The same web build in front of a second host (port 3103), on port 3104: pages from the build, `/api` to that host. The nutrition tests use it |
| `tests/accounts.e2e.ts` | Signing in and joining, on a host that is not in development mode (port 3105) and a second build of the web app that reaches it (port 3106), so the cookie goes through the `/api` rewrite: the link printed on the server, inviting, joining under another name of the address, signing out and in, and a session that ends. In five projects of its own (`accounts-en` and so on) that run one after another, because the server's link is for the one organiser |
| `tests/nutrition.e2e.ts` | Turn nutrition on in settings, type a food's values, read them after a reload, turn it off and find none of them; and a scanned product filled in from its label, then listed under "Data gaps". In five projects of its own (`nutrition-en` and so on) that run one after another, because they share a person whose switch changes every screen |
| `tests/support.ts` | Seeds foods and packages through the host's API (set-up is not what is tested) and gives each test the screens' own messages for the run's language, so the same test reads English, Dutch and the pseudo-locales |
| `stub/usda-database.ts` | Writes a made-up USDA database (`e2e/usda-fdc.sqlite`, ignored by git) before the nutrition host starts, so no run needs the download |
| `stub/open-food-facts.ts` | A stand-in for Open Food Facts on port 3102, so no run reaches the real service: barcodes starting with 99999 are "Test Cola" (330 ml, by Testco, with label values but no protein), every other is unknown. Like the real API it returns only the fields asked for, and it refuses a User-Agent that is not `Gramstock/<version>` alone. The host is started with no wait between lookups (`GRAMSTOCK_OPEN_FOOD_FACTS_GAP_MS=0`), because five projects look barcodes up at once |
| `tests/scan.e2e.ts` | The scan screen: scan in, scan out and open by typed barcode; an unknown barcode opens the food form, filled in from the stand-in when it knows the barcode (and saved, so the next scan finds the food) or empty with a note when it doesn't |
| `tests/same-product.e2e.ts` | A product there is already is said on the food form while it is typed, with Save off; another size saves |
| `tests/live.e2e.ts` | Live updates with two browser contexts as two phones: a package opened on one shows on the other; an edit made on one shows "changed since you opened it" on the other, whose save is refused; a cut stream shows "not live" and catches up |
| `tests/recipes.e2e.ts` | The recipe screens: type a recipe with a category made in place, scale it, open its dish and come back, find it by ingredient; move a step by buttons and by dragging; delete it; two people editing one recipe |
| `tests/templates.e2e.ts` | The template editor: write a template with all three kinds of part, be told what is missing, open it again after a reload, move and remove parts, delete it; the recipe list names the part a template is missing, and calls it cookable once the food is in |
| `tests/cooking.e2e.ts` | Cooking: confirm a cook and see stock change and the leftovers added, undo it; cook mode keeps its ticks over a reload and changes nothing until the cook is saved; a recipe that relies on food past its date warns, and asks before cooking starts |
| `tests/household.e2e.ts` | The household in settings: add someone without a login, rename and remove them; choose your colour; rename the household and see it in the side bar. The five projects share the one household and person, so each saves the same values, which a repeat leaves unchanged |
| `tests/meals.e2e.ts` | Cooking from the plan: cook a planned meal, saying who ate, eat its leftovers, then undo both and see stock as it was |
| `tests/bowls.e2e.ts` | A meal from a template: plan a bowl for two, swap a food, cook it, and find stock and the leftovers right; a bowl of food that isn't in the house says so, and is removed again |
| `tests/plan.e2e.ts` | The week plan: plan a recipe from its page, see what stock is missing, change the amount and remove it; add a food from a day's cell and move between weeks; save the slot and week start settings; reach the plan from the navigation. The projects share one plan, so each finds its meals by name |
| `tests/shopping.e2e.ts` | The shopping list: type a food with an amount and something else, and tick one off on a second screen |
| `designs/` | Not a test: `bun run designs` draws the pictures of the designs, as [web/docs/design/README.md](../web/docs/design/README.md) says. It lives here for the browser. Its own tests need none and run in `bun run check` |
| `tests/home.e2e.ts` | Home: the app opens on it, with today's meals and the package past its date; "Cooked" opens Log a meal and a line opens the stock view on its status |
| `tests/theme.e2e.ts` | The page turns dark and light with the device's setting |
| `tests/stock.e2e.ts` | The flows: open, freeze and use up packages and read overdue from the date; add packages by typing the date as printed; the expiry list and the navigation; browsing the food tree; the page's language and direction |

Why it is built this way is in [decisions/architecture.md](../docs/decisions/architecture.md) (2026-12-22). In short: ports differ from the development servers' so both can run; the web app is a production build, because the development server blocks its own scripts when opened by IP address; each test makes foods under a name of its own, so tests share one database without meeting; files end in `.e2e.ts` because `bun test` would run `*.spec.ts`; the servers it starts run with `NODE_ENV=test`, so they read [`.env.test`](../.env.test) and not your `.env.local`. These tests are not part of `bun run check`, which must stay quick and needs no browser.
