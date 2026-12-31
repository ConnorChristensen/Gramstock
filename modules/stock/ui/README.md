# stock/ui

The stock screens ([D](../../../docs/features/d-stock/prd.md)), as React components that the web shell mounts (ERD section 10, rule 6). They know nothing about the host's address or how requests are sent: the shell gives them typed query utilities (`StockApiProvider`, `src/api.tsx`) made from the stock and catalog contracts, and the person's language as a prop.

| File | What it holds |
|---|---|
| `src/food-stock.tsx` | One food's stock for another screen's panel: the same details and actions, without the list |
| `src/stock-data.ts` | What the screens read and do: the packages with the foods around them, and the package actions |
| `src/stock-view.tsx` | **The stock view (D13):** the data, the level of grouping, the search box and status filters, and the details in a panel or over the list |
| `src/stock-table.tsx` | The dense table: a row per category or product, coloured by its worst status; with one row per product it adds brand and package size (D13, D14) |
| `src/stock-details.tsx` | A chosen category's products, or a product's packages with their marks, dates and actions (D4, D5, D6, D8, D9, D10) |
| `src/add-packages.tsx` | **Adding a package by hand (D1, D13):** one dialog: find a product by name or brand (categories are not offered), type the date as printed (read in the household's date order, C6; an impossible date blocks Add), say whether it goes into the freezer, and for a loose product how much there is |
| `src/add-form.ts` | What is typed there (count, amount, date) read into what the API takes, as pure functions with a code for each failure |
| `src/scan-view.tsx` | **The scan screen (D1, D2, D3, D5, D8, D9, D17):** four modes, Purchase, Consume, Open and Bin (`scan-mode.tsx`), shared with every screen through the host, whose phone scans it shows and dates. Scan in stays on the camera: a known barcode opens an entry for the printed date (and the amount for a loose product), an unknown one can be attached to a product or created (`add-barcode.tsx`). A typed barcode takes the same path ([decision](../../../docs/decisions/stock.md)) |
| `src/recent-scan-list.tsx` | **Scanned in, last hour (D16),** on the scan screen: the packages and unknown barcodes scanned in from any device, newest first, with Undo for a package and "Add it as a food" for a barcode. It reads again on live changes and every 30 seconds |
| `src/add-barcode.tsx` | **An unknown barcode (D3):** a panel that opens the food form with it, or adds it to a product found by name or brand that has no barcode yet (B3). After a scan in, saving the new product comes back to the scan screen with its entry open (`initialBarcode`) |
| `src/barcode-camera.tsx` | The camera and the detector: the browser's own `BarcodeDetector` where it reads EAN-13, EAN-8, UPC-A and UPC-E, else the `barcode-detector` ponyfill on zxing-wasm with its `.wasm` served from the address the shell gives (`wasmUrl`). Where the address is not secure (J9), or the camera is missing, refused or broken, it says which and the typed barcode remains |
| `src/scan-model.ts` | What the scan screen decides without a camera: the same code within 3 seconds is one scan, what a typed barcode must look like, which package an open scan opens (from the contract, shared with the host) |
| `src/field.tsx` | A labelled input with a fixed-height line for what is said about the typing, shared by the add dialog and the scan entry |
| `src/settings-view.tsx` | **The settings page (C6):** Household and Personal tabs; other modules' household and personal cards are handed in by the shell, the household's shown first. Its own setting is the household's date order for typing a printed date, day-month-year or month-day-year, saved in stock's household settings. It saves against the version it opened with and says when the settings changed since (J8) |
| `src/scanner-address-card.tsx` | The household settings' card for the scanner address (D17): an organiser makes or replaces it, and it is shown once |
| `src/stock-display.ts` | The package actions, the wording of amounts and statuses, and the status colours |
| `src/product-name.ts` | A product named with the person's pattern (B19) |
| `src/use-stored-level.ts` | The level of grouping, kept in the browser's local storage (D13) |
| `src/stock-model.ts` | Grouping by category at a level, rows, sorting, search and filters, as plain functions (tested without a screen) |
| `src/api.tsx` | The provider and hook that carry the API utilities |
| `src/errors.ts` | A refusal's code as a message. An exhaustive `switch`, so a new code in the contract does not compile until it has one |
| `src/format.ts` | Amounts and dates through `Intl`; g and ml become kg and L from 1000 |
| `src/messages.ts`, `messages/` | The messages (English and Dutch), typed down to their parameters: [decision](../../../docs/decisions/architecture.md) |
| `tests/` | `messages.test.ts`, `format.test.ts`, `add-form.test.ts`, `scan-model.test.ts` and `stock-model.test.ts` run with `bun test`; `*.vitest.tsx` run with Vitest (`bun run test:web`): the view in a DOM against an in-memory stand-in for the APIs |

It is built from the shared [`ui/`](../../../ui/README.md) components (buttons, dialogs, inputs, alerts) with Tailwind classes, and uses start/end directions only, so right-to-left works.

An action sends a movement ID the component chose (ERD rule 6.8), so sending it twice changes nothing, and refreshes the lists on success. A refusal appears as a message in the person's language.

Built for hundreds of foods: the catalog is asked for the whole list at once, and what a date means only for an opened product. Links to the food form ("Open this food" and "Open this category" in the details) lead to the [catalog's screens](../../catalog/ui/README.md). An unknown barcode's Open Food Facts lookup happens on the catalog's food form, which the scan screen opens. Expiry has no screen of its own: the stock view's status filters cover it ([decision](../../../docs/decisions/stock.md#2026-12-22-expiry-is-a-filter-of-the-stock-view-not-a-screen-of-its-own)). Lists refetch when the live stream reports a change (J8, through the web shell). Not built yet: the link from the camera message to the certificate setup page (J9, built with the install), and paging for very long lists.
