# host

One Hono process on Bun that mounts the installed modules (identity, catalog, stock, recipes, nutrition, planner, shopping and ai so far), opens and migrates one SQLite file, and serves their HTTP APIs. It is the only place that knows which modules are installed and who is asking ([ERD section 12](../docs/erd.md#12-running-across-processes-events-request-context-workflows)).

| File | What it does |
|---|---|
| `src/config.ts` | Reads and checks the settings; a bad one stops the start and is named |
| `src/database.ts` | Opens the file (WAL, foreign keys on), runs the host's and each module's migrations, writes `host_module` |
| `src/backup.ts` | Copies the database before a risky migration, and by hand with `bun run db:backup` |
| `src/sessions.ts`, `src/auth-routes.ts` | Who is asking, from the session cookie; signing in and out, links and passwords under `/auth` |
| `src/scanner.ts`, `src/scanner-key.ts` | The phone scanner (D17) and the key in its address |
| `src/account-link.ts`, `src/passwords.ts` | `bun run account:link`; Argon2id through `Bun.password` |
| `src/dev-context.ts` | The request context of development mode |
| `src/app.ts` | The routes: `/identity/*`, `/catalog/*`, `/stock/*`, `/recipes/*`, `/nutrition/*`, `/planner/*`, `/shopping/*`, `/ai/*`, `/lookup/barcode/{barcode}`, `/lookup/foods?q=`, `/events`, `/live`, `/modules`, `/auth/*` |
| `src/workflows.ts` | Cooking, logging a meal by name or from a template, eating and their undo, planning and removing a meal from a template, saving each day that has ended (F10) and correcting one (F10a), as repeat-safe steps saved in `host_workflow_run`; unfinished runs are retried at start and then once a minute, backing off. Days that are due are looked for at the same times, so one missed while the host was off is saved at the next start |
| `src/usda.ts` | Opens the local copy of USDA's foods ([sources/usda-fdc](../sources/usda-fdc/README.md)) for the food search |
| `src/live.ts` | One open screen's connection to `/live`: the loop that sends new events |
| `src/main.ts` | Wires the modules together on one connection and one serializer (catalog into stock, recipes, the planner and shopping; stock into shopping; stock into recipes; catalog and identity into nutrition; identity and recipes into the planner), makes the household and the plan's slots if there are none, and starts the server |
| `src/schema.ts`, `drizzle/` | The host's own tables (`host_module`, `host_workflow_run`) and their migrations |
| `scripts/ai-quality.ts` | `bun run ai:test-models`: how well a model reads and converts whole recipes (K7), with time and cost, on made-up recipes in `scripts/ai-cases/`. The expected weights of cups and spoons of dry food there are usual kitchen figures, *unverified*. It spends money only with `--yes`; its first lines say the options |
| `tests/` | Config checks, and the whole flow over HTTP |

## Signing in (A1, A2)
**Every route needs a session**, but `POST /auth/sign-in`, `POST /auth/links/read`, `POST /auth/links/accept` and a scan sent with the household's [scanner key](#scanning-with-a-scanner-app-d17); without one the answer is 401. The check runs before any route is matched, and a test goes through every registered route.

| Route | Body | Does |
|---|---|---|
| `POST /auth/sign-in` | `username`, `password` | sets the `gramstock_session` cookie |
| `POST /auth/links/read` | `token` | what a link is for |
| `POST /auth/links/accept` | `token`, `password`, and `username` to join | uses the link and signs in |
| `POST /auth/sign-out` | | ends this session |
| `POST /auth/password` | `current_password`, `new_password` | changes it and signs out the other devices |

Organisers make links under `/identity/invites`. The first account is made from a link printed on the server, which also serves a locked-out organiser; with a name it makes one for that person:

```sh
bun run account:link          # the organiser longest in the household
bun run account:link Sam
```

- **The cookie** is `HttpOnly` and `SameSite=Lax`, and `Secure` when `GRAMSTOCK_PUBLIC_URL` is HTTPS.
- **A change from another website is refused:** a request other than `GET` with an `Origin` must come from `GRAMSTOCK_PUBLIC_URL` or from the address it was sent to (`Host`, or `X-Forwarded-Host` from the web app).
- **Jobs of the host's own** (saving ended days, following the catalog) act as the organiser longest in the household, signed in or not.

### Development mode
For tests only ([decision](../docs/decisions/architecture.md#2026-12-31-development-mode-is-for-tests-only)). With `GRAMSTOCK_DEV_MODE=1` nobody signs in: every request is made by one fixed person with every permission. Anyone who can reach the port is the household.

## Try it
```sh
bun install
bun run dev            # http://127.0.0.1:3000, database ./gramstock.sqlite (ignored by git); reloads on every code change (bun --hot); a new migration is a SQL file nothing imports, so it does not trigger a reload: save any TypeScript file after generating one
```
The `curl` examples here send no cookie, so try them on a throwaway database without sign-in:
```sh
GRAMSTOCK_DEV_MODE=1 DATABASE_URL=file:./try.sqlite bun run dev
```
IDs are UUIDv7s the client makes (so a retry can't add twice). Any generator works; this one is in the repo:
```sh
id() { bun -e 'import {uuidv7} from "./shared/src/uuid.ts"; console.log(uuidv7())'; }   # run from the repository root
FOOD=$(id); P1=$(id); P2=$(id)
H='content-type: application/json'; B=localhost:3000
c() { curl -s -w '\n' "$@"; }   # curl that ends each answer with a newline

# Create a product: a 1 L carton of milk
c -H "$H" -X POST $B/catalog/foods -d "{\"kind\":\"product\",\"id\":\"$FOOD\",\"name\":\"Milk 1 L\",\"measure\":\"ml\",\"package_size\":1000}"

# Say what its date means and how long it keeps (first save: expected_updated_at is null)
c -H "$H" -X PUT $B/stock/foods/$FOOD/shelf-life -d '{"expected_updated_at":null,"pick":{"kind":"own","values":{"date_type":"best_before","opened":{"amount":4,"unit":"day"},"frozen":{"amount":3,"unit":"month"}}}}'

# Add two packages with the printed date
c -H "$H" -X POST $B/stock/packages -d "{\"ids\":[\"$P1\",\"$P2\"],\"product_id\":\"$FOOD\",\"date\":\"2027-01-15\"}"

# Open one, freeze the other (each movement has an ID too)
c -H "$H" -X POST $B/stock/packages/$P1/open   -d "{\"movement_id\":\"$(id)\"}"
c -H "$H" -X POST $B/stock/packages/$P2/freeze -d "{\"movement_id\":\"$(id)\"}"

# List stock, and how much of the food there is
c "$B/stock/packages?product_id=$FOOD"
c $B/stock/foods/$FOOD/available

# Scan one out: the opened package goes first
c -H "$H" -X POST $B/stock/scan-out -d "{\"movement_id\":\"$(id)\",\"product_id\":\"$FOOD\"}"

# Include removed packages, list what expires within a week, read the changes and the installed modules
c "$B/stock/packages?product_id=$FOOD&include_removed=true"
c "$B/stock/expiring?within_days=7"
c "$B/events?limit=50"
c $B/modules
```
A recipe, over HTTP only so far (create a food to use first):
```sh
RICE=$(id); RECIPE=$(id); DISH=$(id); STEP=$(id)
c -H "$H" -X POST $B/catalog/foods -d "{\"kind\":\"product\",\"id\":\"$RICE\",\"name\":\"Test Rice\",\"measure\":\"g\",\"package_size\":500}"

# Create it, with its step and ingredient. The dish ($DISH) appears in the food list
c -H "$H" -X POST $B/recipes -d "{\"id\":\"$RECIPE\",\"output_food_id\":\"$DISH\",\"name\":\"Test Chili\",\"type\":\"main\",\"steps\":[{\"id\":\"$STEP\",\"text\":\"Simmer.\"}],\"ingredients\":[{\"id\":\"$(id)\",\"step_id\":\"$STEP\",\"food_id\":\"$RICE\",\"amount\":400}]}"

# Read it, list them all, and scale it to make about 1 kg
c $B/recipes/$RECIPE
c $B/recipes
c "$B/recipes/$RECIPE/scaled?target_g=1000"
c $B/recipes/cookable                              # what each recipe is missing from stock
c "$B/recipes/$RECIPE/stock?target_g=1000"          # what stock has for each ingredient
```
`POST $B/recipes/$RECIPE/cook-plan` with `{}` says what cooking it would take, and `POST $B/recipes/cooks` cooks it (a `meal` with `add` also puts it on the plan), with `POST $B/recipes/cooks/<cook id>/undo` to undo; the body is in `modules/recipes/contract/openapi.json`.

To save a change, `PUT $B/recipes/$RECIPE` sends the whole recipe without `output_food_id` and with `expected_updated_at`, the `recipe.updated_at` last read. `POST $B/recipes/$RECIPE/archive` deletes it.

A template (E12), over HTTP only so far: a bowl of 80 g of rice, and up to one garnish. It uses `$RICE` from above; amounts are in each food's own unit.
```sh
TEMPLATE=$(id); SOY=$(id)
c -H "$H" -X POST $B/catalog/foods -d "{\"kind\":\"product\",\"id\":\"$SOY\",\"name\":\"Test Soy Sauce\",\"measure\":\"ml\",\"package_size\":150}"
c -H "$H" -X POST $B/recipes/templates -d "{\"id\":\"$TEMPLATE\",\"name\":\"Test Rice Bowl\",\"type\":\"main\",\"parts\":[{\"id\":\"$(id)\",\"name\":\"Rice\",\"min_count\":1,\"max_count\":1,\"instructions\":\"Cook the rice.\",\"rows\":[{\"food_id\":\"$RICE\",\"amount_each\":80}]},{\"id\":\"$(id)\",\"name\":\"Garnish\",\"min_count\":0,\"max_count\":1,\"rows\":[{\"food_id\":\"$SOY\",\"amount_each\":5}]}]}"
c $B/recipes/templates/$TEMPLATE
c $B/recipes/templates
```
A row can be a category, a product or a recipe's dish. For a category that holds categories, the row also has `ticked`: the foods inside it that are allowed. `PUT $B/recipes/templates/$TEMPLATE` saves it whole with `expected_updated_at`, and `POST $B/recipes/templates/$TEMPLATE/archive` deletes it.

Stop and start the host: the data is still there. Every route, with its inputs and refusals, is in each module's generated `contract/openapi.json`.

## What comes back
- **Success:** JSON; amounts are numbers in g or ml with at most 3 decimals.
- **A refusal:** `{ "defined": true, "code": "REFUSED", "status": 422, "data": { "code": "no_package_to_remove", … } }`. `code` is one of `BAD_REQUEST` 400, `FORBIDDEN` 403, `NOT_FOUND` 404, `CONFLICT` 409, `REFUSED` 422; `data.code` and its parameters say exactly what. Bad input is `BAD_REQUEST` with `data` `{ "code": "invalid_input", "field", "reason" }`.
- **A bug:** 500 with no detail (it is logged).
- **`GET /events?after=<event id>&limit=`:** the events of every module, oldest first, as CloudEvents ([ERD section 12](../docs/erd.md#events-saved-with-the-change-fetched-by-the-receiver)). Kept 30 days.

## Looking up a barcode (D3)
`GET /lookup/barcode/{barcode}` asks [Open Food Facts](../sources/open-food-facts/README.md) about a barcode and answers, in the asking person's language, one of `{ "status": "found", "product": { barcode, name, name_language, brand, measure, package_size, category_tags } }`, `{ "status": "not_found" }` or `{ "status": "unavailable", "reason": "network" | "busy" | "invalid_response" | "source_error" }`. It only suggests: nothing is written to a module, and the household confirms in the food form. The only thing sent to Open Food Facts is the barcode, with the User-Agent `Gramstock/<version>`. Under `next dev` the web app asks for confirmation in a dialog before every lookup (a bug that loops must not get your address blocked); a production build never asks. The first lookup of a barcode takes a few seconds when others are queued ahead of it (15 a minute at most); the host remembers answers until it restarts.

## Scanning with a phone, by hand
Browsers allow the camera only over HTTPS or on `localhost`. Until the install sets this up (J3, J9, [decision](../docs/decisions/product.md#2026-12-22-phones-reach-gramstock-over-https-with-a-local-certificate-by-default)), [Caddy](https://caddyserver.com) can be run by hand in front of the web app. Set `GRAMSTOCK_PUBLIC_URL` to the HTTPS address (step 2), so the cookie is sent over HTTPS only.

1. Start the host (`bun run dev` in the repository root). Stop the web app's dev server if it runs, then start a built one, which a phone can use through a proxy:
   ```sh
   cd web && bun run build && bun run start -H 127.0.0.1 -p 3001
   ```
2. Save this as `Caddyfile` outside the repository, with this computer's network address in place of `192.168.1.20` (on macOS, `ipconfig getifaddr "$(route -n get default | awk '/interface:/{print $2}')"`):
   ```
   {
   	auto_https disable_redirects
   }

   https://192.168.1.20:8443 {
   	bind 192.168.1.20
   	tls internal
   	reverse_proxy 127.0.0.1:3001
   }
   ```
3. Run `caddy run --config Caddyfile`. It may ask for your password, to make this computer trust its certificate too.
4. Send the phone Caddy's root certificate, **only the `.crt`, never the `.key`**: on macOS `~/Library/Application Support/Caddy/pki/authorities/local/root.crt`; `caddy environ` shows the data folder as `caddy.AppDataDir` elsewhere.
5. Trust it on the phone (*unverified* on a real phone). **iPhone:** AirDrop the file, install the downloaded profile in Settings, then switch it on under General, About, Certificate Trust Settings. **Android:** search Settings for "CA certificate" and install the file as one.
6. Open `https://192.168.1.20:8443/scan` on the phone.

Stop Caddy when you're done, and remove the certificate from the phone if you won't use it again.

## Scanning with a scanner app (D17)
Tried with Binary Eye on Android. The phone must reach the web app over the network ([running.md](../docs/running.md#opening-it-from-other-devices-on-your-network)). An organiser makes the household's scanner address in Settings, under "Scanner address"; it looks like this, and is shown only then:

```
http://192.168.1.20:3001/api/scanner/scans?key=<key>
```

In the app's settings, forward scans to it as a JSON POST. Choose the mode on the scan screen (`/scan`), then scan.

- **The key does one thing:** `POST /scanner/scans`. The scans are recorded without a person. A new address ends the old one, and only the key's hash is kept (`host_scanner_key`).
- **It is in the address,** so it shows wherever addresses are logged: the web app's development server leaves these requests out of its log, and a proxy of your own should too.

| Route | Who | Does |
|---|---|---|
| `GET /scanner/address` | anyone signed in | `{ can_change, created_at }`, never the key |
| `POST /scanner/address` | an organiser | makes a new key and returns it |

## Live updates (J8)
`GET /live` is a server-sent events stream for open screens ([ERD section 12](../docs/erd.md#live-updates-to-the-ui-j8)). Try it with `curl -N localhost:3000/live` while changing something in another terminal.
- **`ready`** comes first: `event: ready`, `id:` the cursor, `data: {"resumed": false}`, and `retry: 2000` (the wait before a browser reconnects). `resumed` is true only when the request named a last event (header `Last-Event-ID`, or `?last_event_id=`) that is newer than 30 days: the events after it follow. Otherwise the stream starts from now and the screen fetches everything again.
- **Each event** is a message whose `id` is the event's ID and whose data is the CloudEvents envelope (the same as `GET /events`), from every module in order.
- **`: alive`** comment lines every 5 seconds when quiet. The host looks for new events once a second.
- A person without permission to read gets the same 403 as `GET /events`, not a stream.
- The response says `Cache-Control: no-cache, no-transform`, so a proxy such as the web app's rewrite does not compress and hold the stream back.

## Settings
`bun run dev` reads these through [`.env.schema`](../.env.schema), which declares each one. Change one in `.env.local` in the repository root or in the shell ([how](../docs/running.md#settings)). Started another way, the host reads only the environment.

| Variable | Default | |
|---|---|---|
| `GRAMSTOCK_PUBLIC_URL` | `http://127.0.0.1:3001`; with `bun run dev`, the web app's address | where the app is opened: it builds the command's links, and over HTTPS the cookie is `Secure` |
| `GRAMSTOCK_DEV_MODE` | none | `1` turns sign-in off, for tests only |
| `DATABASE_URL` | `file:./gramstock.sqlite` | `file:<path>` or `file::memory:` |
| `GRAMSTOCK_BACKEND_HOST`, `GRAMSTOCK_BACKEND_PORT` | `127.0.0.1`, `3000` | where to listen |
| `GRAMSTOCK_OPEN_FOOD_FACTS_URL` | `https://world.openfoodfacts.org` | where unknown barcodes are looked up; an `http` or `https` address |
| `GRAMSTOCK_OPEN_FOOD_FACTS_GAP_MS` | `4000` | the wait between two lookups; 4000 keeps under Open Food Facts' 15 reads a minute per IP address, so lower it only for a server of your own or a test stand-in |
| `GRAMSTOCK_AI_API_KEY` | none | the key AI helpers use ([K](../docs/features/k-ai-helpers/prd.md)); a secret, so set it in `.env.local` or the shell. Without it no provider is set up. An organiser still has to turn AI helpers on in Settings. Reading a recipe with it takes up to 2 minutes: a proxy in front of Gramstock has to wait that long |
| `GRAMSTOCK_AI_PROVIDER`, `GRAMSTOCK_AI_MODEL` | `anthropic`, `claude-sonnet-5-6` | who answers. Each call is logged as its outcome, time and token counts, never what was sent or answered |
| `GRAMSTOCK_USDA_DATABASE_URL` | `file:./usda-fdc.sqlite` | the local copy of USDA's foods, made by `bun run usda:download` ([sources/usda-fdc](../sources/usda-fdc/README.md)) |
| `GRAMSTOCK_DEV_LOCALE` | `en-US` | a new household's language (and the development person's), and its country, from the language's region (`en-US` is `US`) |
| `GRAMSTOCK_DEV_TIME_ZONE` | the machine's | a new household's time zone |
| `GRAMSTOCK_DEV_HOUSEHOLD_NAME`, `GRAMSTOCK_DEV_PERSON_NAME` | `Household`, `Organiser` | what a new household and its first person are called |

A **new** household is one made now: these settings are read at the first start of a database, and what was changed since is not undone by them.

## Adding a migration
Edit a module's `adapters/sqlite/src/schema.ts` (or `host/src/schema.ts`), then run `bunx drizzle-kit generate --config drizzle.config.ts --name <what>` in that folder. Migrations are generated, never edited by hand. The host applies them on start, after a [backup](#backups) if they could damage data.

## Backups
`bun run db:backup` copies the database to a new file in `backups/` beside it (`gramstock-<UTC time>.sqlite`, ignored by git), checks the copy and prints its path. It is safe while the host runs. Run it before any destructive change made by hand.

The host does the same by itself before migrating, when a pending migration does anything but create a table or an index or add a column. If the backup fails, nothing is migrated and the host doesn't start.

**To restore:** stop the host, move `gramstock.sqlite`, `gramstock.sqlite-wal` and `gramstock.sqlite-shm` away together, and copy the backup to `gramstock.sqlite`. An old `-wal` file beside a restored database can damage it. After a migration, go back to the code from before it too, or the host migrates the copy again.

Backups are never deleted automatically. They hold the household's data and are on the same disk, so they don't replace a backup elsewhere (J4).
