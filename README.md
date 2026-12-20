# Gramstock

Gramstock is a self-hostable, phone-first household food app. It covers stock, recipes, the week plan, shopping and per-person nutrition, all built around **one shared food list**. Stock and recipes are in grams and millilitres, which is where the name comes from: your stock, in grams. Recipes have a weighed finished weight instead of servings, so one recipe's output can feed another, and each person gets a portion in grams. It is meant for other households too, not only this one: self-hosted, or run by a hosting provider for many households.

**Status:** product requirements and a first-draft ERD (modules and data model), both being iterated. The build has started: the workspace and the `shared/` package exist; no module or app runs yet. Run the checks with `bun install && bun run check`.

Gramstock has its own repository: one repo, with modules anyone can take out (see [erd.md](docs/erd.md#10-repository-one-repo-modules-you-can-take-out)). The author's current Grocy + Tandoor + glue system stays in a separate repo; the [comparisons](docs/comparisons/README.md) record what was learned from it.

| Doc | What it covers |
|---|---|
| [docs/prd.md](docs/prd.md) | Product requirements overview: problem, users, goals, principles, an index of the feature sections, key journeys, out of scope, product-wide open questions, prior art and data sources |
| [docs/erd.md](docs/erd.md) | Technical overview: the modules, which data each owns, the contracts that let storage, backend and UI be swapped, and an index of every table |
| [docs/decisions/](docs/decisions/README.md) | Decisions that involved a tradeoff: what was chosen, what was given up, and why, in one file per topic |
| [docs/reuse.md](docs/reuse.md) | Existing open-source code Gramstock can use, port or learn from, with licences, and the decision to start from scratch |
| [docs/features/](docs/features/) | One folder per lettered section (A–L): `prd.md` holds its requirements (must-have or later) and open questions; `erd.md` holds the tables it needs |
| [docs/comparisons/](docs/comparisons/README.md) | How Gramstock compares with Grocy, Tandoor and other apps, written as "choose this if you need…" in both directions; includes the author's pain points with Grocy and Tandoor |
| [docs/contributing/](docs/contributing/README.md) | How to contribute: rules for the docs, code and git, for people and AI agents alike |

## Repository layout
| Path | What it is |
|---|---|
| `shared/` | Code every module may use: IDs, units, dates, the inheritance rule |
| `checks/` | Tests of the repository's own checks (module boundaries, isolated installs) |
| `docs/` | The documentation (table above) |
| `package.json`, `bun.lock`, `bunfig.toml` | Bun workspace, exact dependency versions, isolated installs |
| `tsconfig.base.json` | Compiler settings every package extends |
| `.oxlintrc.json` | Lint rules (also type-checks) |
| `.dependency-cruiser.cjs` | Module-boundary rules |
| `CLAUDE.md` | Instructions for AI agents |

`modules/`, `host/` and `web/` arrive with the milestones that need them (ERD section 10).
