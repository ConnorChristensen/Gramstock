# stock/ui

The stock screens ([D](../../../docs/features/d-stock/prd.md)), as React components that the web shell mounts (ERD section 10, rule 6). They know nothing about the host's address or how requests are sent: the shell gives them typed query utilities (`StockApiProvider`, `src/api.tsx`) made from the stock and catalog contracts, and the person's language as a prop.

| File | What it holds |
|---|---|
| `src/stock-view.tsx` | **The stock view (D13):** the data, the search box and filters, and the two sections |
| `src/stock-table.tsx` | A section as a dense table: a row per food, coloured by its worst status; choosing a row selects the food (D13, D14) |
| `src/stock-details.tsx` | The selected food's packages with their marks, dates and actions, in a side panel (wide screens) or a modal (D4, D5, D6, D8, D9, D10) |
| `src/add-packages.tsx` | **Adding packages by hand (D1, D13):** a dialog to pick a product (searched by name, accents ignored; categories are not offered), then the number of packages and the date typed as printed (read in the household's date order, C6; the box names the format with an example, shows how the digits were read, and an impossible date blocks Add); a loose product asks for the amount instead and adds one package |
| `src/add-form.ts` | What is typed there (count, amount, date) read into what the API takes, as pure functions with a code for each failure |
| `src/scan-view.tsx` | **The scan screen (D1, D2, D3, D5, D8, D9):** three modes, scan in, scan out and open. Scan in stays on the camera: a known barcode opens an entry for the printed date (and the amount for a loose product; a multipack barcode adds its packages), an unknown one links to the food form with the barcode filled in. A typed barcode takes the same path ([decision](../../../docs/decisions/stock.md)) |
| `src/barcode-camera.tsx` | The camera and the detector: the browser's own `BarcodeDetector` where it reads EAN-13, EAN-8, UPC-A and UPC-E, else the `barcode-detector` ponyfill on zxing-wasm with its `.wasm` served from the address the shell gives (`wasmUrl`). Where the address is not secure (J9), or the camera is missing, refused or broken, it says which and the typed barcode remains |
| `src/scan-model.ts` | What the scan screen decides without a camera: the same code within 3 seconds is one scan, what a typed barcode must look like, which package an open scan opens |
| `src/field.tsx` | A labelled input with a fixed-height line for what is said about the typing, shared by the add dialog and the scan entry |
| `src/settings-view.tsx` | **The settings page (C6):** the household's date order for typing a printed date, day-month-year or month-day-year, saved in stock's household settings. It saves against the version it opened with and says when the settings changed since (J8) |
| `src/stock-display.ts` | The package actions and the wording of dates and statuses that table and details share |
| `src/use-media-query.ts` | Whether the screen is wide enough for the side panel |
| `src/stock-model.ts` | The rows, sorting, search and filters, as plain functions (tested without a screen) |
| `src/api.tsx` | The provider and hook that carry the API utilities |
| `src/errors.ts` | A refusal's code as a message. An exhaustive `switch`, so a new code in the contract does not compile until it has one |
| `src/format.ts` | Amounts and dates through `Intl`; g and ml become kg and L from 1000 |
| `src/messages.ts`, `messages/` | The messages (English and Dutch), typed down to their parameters: [decision](../../../docs/decisions/architecture.md) |
| `tests/` | `messages.test.ts`, `format.test.ts`, `add-form.test.ts`, `scan-model.test.ts` and `stock-model.test.ts` run with `bun test`; `*.vitest.tsx` run with Vitest (`bun run test:web`): the view in a DOM against an in-memory stand-in for the APIs |

It is built from the shared [`ui/`](../../../ui/README.md) components (cards, badges, buttons, alerts) with Tailwind classes, and uses start/end directions only, so right-to-left works.

An action sends a movement ID the component chose (ERD rule 6.8), so sending it twice changes nothing, and refreshes the lists on success. A refusal appears as a message in the person's language.

Built for hundreds of foods: one catalog call for every name, what a date means looked up only for an opened row. Links to the food form (`/foods/new`, and "Edit this food" in a food's details) lead to the [catalog's screens](../../catalog/ui/README.md). An unknown barcode's Open Food Facts lookup happens on the catalog's food form, which the scan screen opens. Expiry has no screen of its own: the stock view's status filters cover it ([decision](../../../docs/decisions/stock.md#2026-12-22-expiry-is-a-filter-of-the-stock-view-not-a-screen-of-its-own)). Lists refetch when the live stream reports a change (J8, through the web shell). Not built yet: the link from the camera message to the certificate setup page (J9, built with the install), and paging for very long lists.
