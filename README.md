# Gramstock

Gramstock is a self-hostable household food app, with a web app designed for the desktop first and a phone app to come. It covers stock, recipes, the week plan, shopping and per-person nutrition, all built around **one shared food list**. Stock and recipes are in grams and millilitres, which is where the name comes from: your stock, in grams. Recipes have a weighed finished weight instead of servings, so one recipe's output can feed another, and each person gets a portion in grams. It is meant for other households too, not only this one: each household self-hosts its own instance.

**Status:** product requirements and a first-draft ERD (modules and data model), both being iterated. The build has started: the workspace, the `shared/` package and the catalog and stock modules (logic, HTTP routes, events, memory and SQLite storage) and the host that serves them exist. `bun run dev` starts the host on a SQLite file in development mode (no sign-in); [host/README.md](host/README.md) has the `curl` commands to try it. `web/` is the web app: the stock view, the expiry list, the food list and its form, and settings (`web/README.md`). Run the checks with `bun install && bun run check`; the end-to-end tests are `bun run test:e2e` (`e2e/README.md`).

Gramstock has its own repository: one repo, with modules anyone can take out (see [erd.md](docs/erd.md#10-repository-one-repo-modules-you-can-take-out)). The author's current Grocy + Tandoor + glue system stays in a separate repo; the [comparisons](docs/comparisons/README.md) record what was learned from it.

| Doc | What it covers |
|---|---|
| [docs/personas/](docs/personas/README.md) | Who Gramstock is for: the organiser, members, nutrition trackers and the host, with what each needs and doesn't |
| [docs/prd.md](docs/prd.md) | Product requirements overview: problem, users, goals, principles, an index of the feature sections, key journeys, out of scope, product-wide open questions, prior art and data sources |
| [docs/erd.md](docs/erd.md) | Technical overview: the modules, which data each owns, the contracts that let storage, backend and UI be swapped, and an index of every table |
| [docs/decisions/](docs/decisions/README.md) | Decisions that involved a tradeoff: what was chosen, what was given up, and why, in one file per topic |
| [docs/reuse.md](docs/reuse.md) | Existing open-source code Gramstock can use, port or learn from, with licences, and the decision to start from scratch |
| [docs/features/](docs/features/) | One folder per lettered section (A–L): `prd.md` holds its requirements (must-have or later) and open questions; `erd.md` holds the tables it needs |
| [docs/comparisons/](docs/comparisons/README.md) | How Gramstock compares with Grocy, Tandoor and other apps, written as "choose this if you need…" in both directions; includes the author's pain points with Grocy and Tandoor |
| [docs/contributing/](docs/contributing/README.md) | How to contribute: rules for the docs, code and git, for people and AI agents alike |

## Repository layout
Code lives in `shared/` (what every module may use), `ui/` (the components every module's screens use) and, as the milestones need them, `modules/`, `host/` and `web/` ([ERD section 10](docs/erd.md#10-repository-one-repo-modules-you-can-take-out)). `checks/` tests the repository's own checks, and `docs/` holds the documentation. Each folder has a README saying what it is for.
