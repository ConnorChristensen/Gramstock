# web

The reference web app: a Next.js shell (React, server-side rendering) that shows the installed modules' screens (`modules/*/ui`) and nothing else (ERD section 10, rule 6). It is a client of the module APIs like any other: it never reads storage.

**How every screen should look and behave is in [docs/](docs/README.md).** Read the screen's file there before building or changing it.

| File | What it does |
|---|---|
| `src/app/today/` | Home: the shell puts stock's, recipes' and the planner's parts into the today screen's places (`/` redirects here) |
| `src/app/stock/page.tsx` | Fetches what the stock view shows on the server, then hands it to TanStack Query in the browser |
| `src/app/foods/page.tsx` | The food tree, read in the browser |
| `src/app/plan/page.tsx` | The week plan; `?add=<recipe id>` or `?template=<template id>` opens it to plan that recipe or template, `?date=` on that day's week |
| `src/app/nav.tsx` | The side bar (wide screens), the bottom bar with its More sheet (phones) and the not-live line on every screen, labelled with the screens' own titles |
| `src/lookup/` | The calls to the host's lookups: a barcode (D3), and a food by name in the local USDA copy (B4). Under `next dev`, a barcode is only looked up after a yes to a dialog, so a looping bug can't get the address blocked; the dialog says why it is asked and what declining costs |
| `src/app/scan/page.tsx` | The scan screen; the camera and the lookups run in the browser |
| `src/app/zxing-wasm/reader.wasm/route.ts` | Serves the barcode reader's `.wasm` from the installed `zxing-wasm` package, so scanning asks no CDN. It reads the file by path from `web/node_modules`, because the bundler would otherwise compile it into the app |
| `src/app/foods/shelf-lives/page.tsx` | The shelf lives and their editor (C2b) |
| `src/app/foods/new/page.tsx` | The new-food form; `?barcode=` fills its barcode box (an unknown scan comes here) |
| `src/app/log/` | Log a meal: the recipes module's page, given the plan and the people from the planner's |
| `src/app/recipes/` | The recipe list, a recipe's page and the editor; `templates/` the same for a template; `editor.tsx` says where the editor leads after a save or a delete, `recipe.tsx` puts the catalog's food form and stock's details in a recipe page's panel (`templates/template-view.tsx` in a template page's), and the planner's "Add to plan" beside its buttons |
| `src/app/settings/page.tsx` | The settings page, with the identity, catalog, nutrition and planner cards it takes; `members.tsx` puts each person's usual portion on the Members card |
| `src/app/providers.tsx` | The query client, the API utilities the screens use, and the live connection |
| `src/live/live-updates.tsx` | Live updates (J8): follows the host's stream through `/api/live`, marks every active query stale on an event (or on a connection that could not continue), and tells the navigation bar whether the screen is live |
| `src/api/clients.ts` | Typed clients of the module APIs, made from their contracts with oRPC |
| `src/locale.ts` | The language of a request |
| `src/app/manifest.ts` | Makes the app installable ("add to home screen"); there is no service worker |
| `postcss.config.mjs`, `src/app/globals.css` | Tailwind: the shared theme from `ui/` and the folders it scans for classes |
| `next.config.ts` | Compiles the workspace packages (they ship TypeScript); sends the browser's `/api/*` to the host, so the phone talks to one address and nothing needs CORS; keeps a trailing slash as sent ([decision](../docs/decisions/architecture.md#2026-12-24-the-web-app-leaves-a-trailing-slash-as-sent)) |
| `vitest.config.ts` | Runs the `*.vitest.tsx` tests of the web app and of the modules' `ui/` packages |

## Running it
```sh
bun install
bun run dev                                  # the host, http://127.0.0.1:3000 (development mode)
cd web && bun run dev                        # the web app, http://127.0.0.1:3001, reloads on change
# or, as a household runs it:
cd web && node node_modules/next/dist/bin/next build && node node_modules/next/dist/bin/next start -p 3001
```
Open `http://localhost:3001/stock`. The web app finds the host through `GRAMSTOCK_BACKEND_URL` (default `http://127.0.0.1:3000`). The dev scripts take that address and both ports from [`.env.schema`](../.env.schema) ([how to change them](../README.md#running-in-development-mode)); `next build` and `next start` don't read it. Next.js runs on Node.js; the host runs on Bun.

## Language
Until sign-in exists the web app does not know the person's language, so it follows the browser's `Accept-Language` header, and `GRAMSTOCK_WEB_LOCALE` (`en`, `nl`, or the pseudo-locales `en-XA` and `en-XB`) overrides it. Only languages with messages are offered; anything else is English.

## Known gaps
- **Not tried on a real phone:** camera scanning over HTTPS ([by hand](../host/README.md#scanning-with-a-phone-by-hand)) and live updates. Phone widths are checked in Playwright's Pixel 7 emulation only.
- **Firefox and WebKit are not run** by the end-to-end tests, only Chromium. Dragging in the recipe editor is the browser's own, so it is only tried there.
- **The "changed since you opened it" notice** is tested on the food form; the settings page's is not.
- **Long lists are drawn whole.** Built for hundreds of foods; thousands would need paging or a virtual list.
