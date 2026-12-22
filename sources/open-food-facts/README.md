# open-food-facts

Looks a barcode up on [Open Food Facts](https://world.openfoodfacts.org) and answers with a suggestion for the food form (D3, L10). It implements `BarcodeLookupPort` from [`shared/src/barcode-lookup.ts`](../../shared/src/barcode-lookup.ts); the host serves it at `GET /lookup/barcode/{barcode}`. A source only suggests: it imports `shared/` and nothing else (checked by `bun run boundaries`), and it never writes to a module.

| File | What it does |
|---|---|
| `src/open-food-facts.ts` | `createOpenFoodFacts({ baseUrl, version, fetch, sleep })`: the queue, retries and the remembered answers |
| `src/response.ts` | The Zod schemas of Open Food Facts' answers (API v3.6), and the conversion to a suggestion |
| `tests/` | The adapter against made-up answers in the real shapes; no network |

## How it behaves
- **Terms of use** (read 2026-12-22): at most 15 product reads a minute per IP address, so requests go **one at a time, 4 seconds apart**; 429 and 503 are tried again up to 3 times, waiting as `Retry-After` says or 2, 4 and 8 seconds, then the answer is `unavailable` with reason `busy`. The User-Agent is `Gramstock/<version>` with no contact ([decision](../../docs/decisions/product.md#2026-12-22-the-open-food-facts-user-agent-names-the-app-and-its-version-with-no-contact)).
- **A bounded queue:** at most 5 lookups wait at once; one more is answered `unavailable` (`busy`) immediately and sends nothing, so a loop of different barcodes can't build up requests.
- **Once per barcode:** a found or not-found answer is remembered (per language) until the process restarts. An `unavailable` answer is not, so the next scan tries again.
- **Not found is only a 404 with `result.id` `product_not_found`.** A server error, a bad shape or no network is `unavailable`, never "not found": the household is not told a product doesn't exist when the lookup failed.
- **What is read:** `product_name_<household language>`, otherwise `product_name` with the product's `lang` (L10); the first of `brands`; `product_quantity` with `product_quantity_unit`, **only when the unit is `g` or `ml`** (any other is left out, not converted by guess); and `categories_tags`, kept as Open Food Facts' language-neutral codes for suggesting categories later. Anything missing is null. Nutrition is not read: the nutrition module does that later.
- **Volunteer data is not trusted:** the household always confirms the suggestion, because names and sizes are typed in by volunteers (an unrelated word was seen as `product_name` on a product whose `product_name_en` was right).
- **Barcodes that aren't 6 to 14 digits** are not sent; they answer "not found".
- **Not done:** multipack detection (B3: Open Food Facts doesn't say, so the household sets the packages per scan), category suggestions from `category_tags` (D3), shelf lives (C).

Free of Bun- and Node-only APIs: `fetch` and the wait are passed in, so it runs on either.
