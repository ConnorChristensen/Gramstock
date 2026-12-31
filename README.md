# Gramstock

Gramstock is a self-hostable household food app, with a web app designed for the desktop first and a phone app to come. It covers stock, recipes, the week plan, shopping and per-person nutrition, all built around **one shared food list**. Stock and recipes are in grams and millilitres, which is where the name comes from: your stock, in grams. Recipes have a weighed finished weight instead of servings, so one recipe's output can feed another, and each person gets a portion in grams. It is meant for other households too, not only this one: each household self-hosts its own instance.

**Status:** product requirements and a first-draft ERD (modules and data model), both being iterated. The build has started: the workspace, the `shared/` package and the identity, catalog, stock, recipes, nutrition, planner and AI modules (logic, HTTP routes, events, memory and SQLite storage) and the host that serves them exist. The household has a name and a time zone, and people can be added to it, each with a colour. Everyone signs in with a username and password, invited by a one-time link. Recipes can be written, read and scaled, on screen and over HTTP, and say which can be cooked from what is in stock. With AI turned on, a recipe's text is read and converted into a filled-in form. A recipe can be cooked step by step, which takes its amounts from stock and keeps the leftovers, and the cook undone. Templates, which say what a meal is made of, can be written, changed and deleted, and say whether one can be made from what is in stock. A meal can be planned from one, filled with what is in the house and any food swapped; it gets a recipe of its own, which goes when the meal does. A week of meals can be planned, with who eats how much, leftovers and single foods, and says what stock is missing for them. A planned meal can be cooked or eaten from the plan, which changes stock, and undone. Each person can turn nutrition on, in kcal or kJ, and type a product's values per 100 g or ml from its pack have a scanned barcode's label values filled in, or pick a loose food's from a local copy of USDA's Foundation Foods (`bun run usda:download`); the food list shows which products lack a value, and nothing else is worked out from them yet. `web/` is the web app: Home, with today's meals and what needs attention, the week plan, the stock view, the expiry list, the recipes, the food list and its form, and settings with the household and its members (`web/README.md`). Run the checks with `bun install && bun run check`; the end-to-end tests are `bun run test:e2e` (`e2e/README.md`).

Gramstock has its own repository: one repo, with modules anyone can take out (see [erd.md](docs/erd.md#10-repository-one-repo-modules-you-can-take-out)). The author's current Grocy + Tandoor + glue system stays in a separate repo; the [comparisons](docs/comparisons/README.md) record what was learned from it.

| Doc | What it covers |
|---|---|
| [docs/personas/](docs/personas/README.md) | Who Gramstock is for: the organiser, members, nutrition trackers and the host, with what each needs and doesn't |
| [docs/prd.md](docs/prd.md) | Product requirements overview: problem, users, goals, principles, an index of the feature sections, key journeys, out of scope, product-wide open questions, prior art and data sources |
| [docs/erd.md](docs/erd.md) | Technical overview: the modules, which data each owns, the contracts that let storage, backend and UI be swapped, and an index of every table |
| [docs/user-flows.md](docs/user-flows.md) | The paths a person takes through the app as it is built, as diagrams |
| [docs/decisions/](docs/decisions/README.md) | Decisions that involved a tradeoff: what was chosen, what was given up, and why, in one file per topic |
| [docs/reuse.md](docs/reuse.md) | Existing open-source code Gramstock can use, port or learn from, with licences, and the decision to start from scratch |
| [docs/features/](docs/features/) | One folder per lettered section (A–L): `prd.md` holds its requirements (must-have or later) and open questions; `erd.md` holds the tables it needs |
| [docs/comparisons/](docs/comparisons/README.md) | How Gramstock compares with Grocy, Tandoor and other apps, written as "choose this if you need…" in both directions; includes the author's pain points with Grocy and Tandoor |
| [docs/contributing/](docs/contributing/README.md) | How to contribute: rules for the docs, code and git, for people and AI agents alike |

## Food dates are estimates
**Gramstock can't tell whether food is safe to eat.** Dates marked "estimated" are worked out from the shelf lives a household chose, not from the package, and food can go bad before its date. Follow the date and the storage advice on the package, and when in doubt, throw it out. Gramstock comes without warranty ([LICENSE](LICENSE)).

## Running it
Gramstock runs from the source while it is being built. You need [Bun](https://bun.sh) and, for the web app, Node.js.

Start the host (the API) in one terminal, from the repository root:
```sh
bun install
bun run usda:download  # once, optional: USDA's foods, to search from a loose food's form (sources/usda-fdc/README.md)
bun run dev            # http://127.0.0.1:3000
```
and the web app in a second one:
```sh
cd web
bun run dev            # http://127.0.0.1:3001
```
Then make the first account: in the repository root, run the command below, open the link it prints and choose a username and password. Invite the others from Settings. The same command makes a new-password link if you are locked out.
```sh
bun run account:link
```
Both servers reload when you change code. Your data is kept in `gramstock.sqlite` in the repository root (ignored by git); delete it while the host is stopped to start empty.

The settings of the host and the web app's development server are declared in [`.env.schema`](.env.schema), read by [Varlock](https://varlock.dev). To change one on your machine, put it in `.env.local` in the repository root (ignored by git), for example `GRAMSTOCK_BACKEND_PORT=4000`, or set it in the shell, which wins. Tests don't read `.env.local`: they use [`.env.test`](.env.test).

**The web app listens on `127.0.0.1` only by default.** It passes `/api/*` on to the host.

### Opening it from other devices on your network
**Passwords cross your network unencrypted** until HTTPS is set up (J9), so use one you use nowhere else, and do this only on a network where you trust everyone.

1. Find the network address of the computer running Gramstock (it looks like `192.168.1.20`): on macOS with the command below, on Linux with `hostname -I`.
   ```sh
   ipconfig getifaddr "$(route -n get default | awk '/interface:/{print $2}')"
   ```
2. Create `.env.local` in the repository root, or add to it if it exists, with that address:
   ```sh
   GRAMSTOCK_WEB_HOST=192.168.1.20
   ```
3. Start the host and the web app with `bun run dev` as above, restarting the web app if it was already running. The host stays on `127.0.0.1`: other devices reach it through the web app.
4. Open `http://192.168.1.20:3001/stock` on any device on the network, including this computer (`localhost` no longer answers), and sign in. If your computer's firewall asks, allow incoming connections.

To go back to this computer only, remove the line and restart the web app. If the computer's address changes, update the line.

- **Use the address itself, not `0.0.0.0`.** Next.js then blocks its development files for other devices, and the page loads but does not respond.
- **Camera scanning does not work on this address:** browsers allow the camera only over HTTPS or on `localhost`.

The host's settings (address, database file, language) and `curl` commands to try the API are in [host/README.md](host/README.md); the web app's are in [web/README.md](web/README.md).

## Repository layout
Code lives in `shared/` (what every module may use), `ui/` (the components every module's screens use) and, as the milestones need them, `modules/`, `host/` and `web/` ([ERD section 10](docs/erd.md#10-repository-one-repo-modules-you-can-take-out)). `checks/` tests the repository's own checks, and `docs/` holds the documentation. Each folder has a README saying what it is for.
