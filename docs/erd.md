# Gramstock: data model and module overview

> **Status: first draft, to iterate.** This document covers the technical side the [PRD](prd.md) leaves out: how Gramstock splits into modules, which module owns which data, and how the modules talk to each other. Each feature's tables are in `features/<feature>/erd.md`.
> The model is **logical**. It names entities, fields, logical types and relationships, but no database engine, language or framework. Those are chosen per adapter (see section 2).
> Decisions with a tradeoff are in [decisions/](decisions/README.md).

## 1. Goals of the technical design
1. **Modular.** Gramstock is a set of modules that can be combined into different apps. A pantry app is *catalog + stock*; a nutrition tracker is *catalog + nutrition*; a recipe manager is *catalog + recipes*; the full Gramstock is all of them.
2. **Swappable layers.** Storage, backend and UI are separate. Anyone can replace one without touching the others, as long as the replacement keeps to the **contracts** (section 3).
3. **Stock and nutrition are independent.** Neither module needs the other. When both are present, nutrition reads "which products are in stock" through an optional interface (section 5).
4. **Worldwide from the start.** No module, contract or screen assumes one language or country (section 13).
5. **Open source, MIT.** The code is free to use. If the project makes money, it does so from convenience: hosting and AI integration, never from paywalled code.

## 2. Layers

```
┌──────────────────────────────────────────────────────────────┐
│ UI         reference web app (PWA) · or any other client      │
└───────────────▲──────────────────────────────────────────────┘
                │ public HTTP API (oRPC contract per module, published as OpenAPI)
┌───────────────┴──────────────────────────────────────────────┐
│ Host       one process that mounts the chosen modules,       │
│            handles auth, routing, events and migrations      │
│ ┌────────┐┌───────┐┌──────┐┌───────┐┌─────────┐┌───────┐…    │
│ │identity││catalog││stock ││recipes││nutrition││planner│     │
│ └───┬────┘└───┬───┘└──┬───┘└───┬───┘└────┬────┘└───┬───┘     │
└─────┼─────────┼───────┼────────┼─────────┼─────────┼─────────┘
      │ storage port (one per module)                │
┌─────▼─────────▼───────▼────────▼─────────▼─────────▼─────────┐
│ Storage    reference adapters: SQLite (self-host),           │
│            Postgres · or any other                           │
└──────────────────────────────────────────────────────────────┘
```

| Layer | What it is | The swap point |
|---|---|---|
| **Storage** | Each module defines a **storage port**: the reads and writes it needs, in its own terms. An adapter implements the port for one database and carries that database's table definitions and migrations. The database itself (a SQLite file, a Postgres server) isn't part of Gramstock: a self-hoster picks it with one setting (`DATABASE_URL`); a developer installs the adapter package they need. | The port interface, plus the logical tables in the feature ERDs. A new adapter must pass the module's storage test suite. |
| **Backend** | Each module implements its business rules and exposes an HTTP API. A **host** process mounts whichever modules are installed. | The module's **contract** (oRPC routes and Zod schemas, published as OpenAPI) and **event schemas**. Any backend that passes the contract tests can replace a module, or the whole host. |
| **UI** | Talks only to the public HTTP APIs. Never reads storage directly. The reference app renders pages on its server (Next.js), which calls the APIs like any other client. | The same contracts: TypeScript clients get their types from the contract package; any other client uses the OpenAPI file. The reference UI shows features only for the modules the host reports as installed. |
| **Data sources** | Adapters for Open Food Facts and USDA FoodData Central. They suggest data; the user confirms; the result is written through the module APIs. | A small "lookup" interface per kind of source (product by barcode, food by name). USDA's Foundation Foods and SR Legacy are searched in a local SQLite database of their own ([sources/usda-fdc](../sources/usda-fdc/README.md)). |

## 3. Contracts
The contracts are what holds Gramstock together. Everything else can be replaced.

1. **HTTP API per module**, defined with oRPC and Zod, and published as an OpenAPI file for other languages. Versioned with the module, using semantic versioning. Breaking changes need a new major version.
2. **Events per module.** A module announces changes ("a food was archived", "a package changed") so other modules can react, without knowing who listens. Events are saved with the change and fetched by the receivers (section 12). Event payloads are versioned like the API.
3. **Optional-capability interfaces.** When one module *can* use another but doesn't *need* it (nutrition using stock), it goes through a named interface with a defined fallback for when the other module isn't installed (section 5).
4. **Export format per module.** Each module exports and imports its own household data as JSON with a module name and schema version. A household export is a bundle of the installed modules' exports plus a manifest (J4). Each module also offers a repeat-safe **purge** of one household's data (used by the purge workflow, section 12).
5. **Storage port per module**, with a test suite any adapter must pass.
6. **Request context**, defined once in `shared/`: the person, role, permissions, language and time zone every module call carries (section 12).

Each module's contracts live in its own `contract/` folder and are published as their own package (section 10). Contracts are written first, and everything that crosses them takes its types from them (section 11).

## 4. Modules and ownership
Every table belongs to exactly **one** module, and only that module writes it. Table names start with the module name.

| Module | Owns | Needs | Can use if present | Features |
|---|---|---|---|---|
| **identity** | instance settings, users, credentials, households, people (members), invites | – | – | A, J |
| **catalog** | the food list: foods (products and categories), memberships, barcodes, density, average unit weights, inheritance choices | identity | – | B |
| **stock** | packages, movements, shortfalls, keep-stocked rules, shelf lives | catalog | – | B9, C, D |
| **recipes** | recipes, ingredients, steps, tags, finished weights, containers, cooks (batches made) | catalog | stock (cookable now, leftovers first, deductions) | E |
| **nutrition** | nutrients, nutrient values per food, people's nutrition settings and targets, the built-in guideline, food groups, day snapshots | catalog, identity | stock (ranges from what's in stock), recipes (recipe nutrition) | B3, B5, E4, F3, F6, F7, F10, F11, I |
| **planner** | meal slots, plan entries, portions, default portion sizes | catalog, identity | recipes, stock, nutrition | F |
| **shopping** | the shopping list | catalog | stock, planner, recipes | G |
| **ai** | AI provider settings, household opt-in, suggestions | identity, catalog, recipes | any module, and the host's saved errors (reads only) | K |

**Today (H)** owns no data: the UI composes it from planner, nutrition, stock and recipes.

### Dependency graph
Arrows point from a module to what it uses. Solid: required. Dashed: optional, with a fallback. The graph has no cycles: a module never depends on a module that depends on it.

```mermaid
flowchart BT
  catalog --> identity
  stock --> catalog
  recipes --> catalog
  recipes -.-> stock
  nutrition --> catalog
  nutrition --> identity
  nutrition -.-> stock
  nutrition -.-> recipes
  planner --> catalog
  planner --> identity
  planner -.-> recipes
  planner -.-> stock
  planner -.-> nutrition
  shopping --> catalog
  shopping -.-> stock
  shopping -.-> planner
  shopping -.-> recipes
  ai --> identity
  ai --> catalog
  ai --> recipes
```

Nutrition needs identity as the planner does: for who is in the household and the country (L5). Nutrition never reads the planner. The planner **pushes** to nutrition: it asks for automatic portions and totals, and hands over each finished day for a snapshot. That keeps nutrition usable without a planner (a plain nutrition label app) and avoids a cycle.

## 5. Keeping stock and nutrition apart
The PRD ties them together in three places. Each goes through an optional interface with a fallback:

| PRD rule | With stock installed | Without stock |
|---|---|---|
| A category's nutrition range comes from its products **in stock** (B5) | nutrition asks stock for the in-stock products of the household | the B5a fallback: the range covers every product in the category |
| Automatic portions use the average of the products **in stock** (F3) | same in-stock list | average of every product in the category |
| Leftovers in stock carry the nutrition they were cooked with (D12) | stock holds the package, pointing at its cook; nutrition saved the cook's values per 100 g | – (no leftovers without stock) |

Stock never reads nutrition. Nothing about packages, dates or deductions depends on nutrient values.

The interface nutrition uses, provided by stock:
- `in_stock_products(among: [product ids]) → [product ids]`: products with at least one package that is not removed and not "probably empty" (D10).

## 6. Rules every module follows
1. **IDs are UUIDv7**, generated by whoever creates the row (server or client). They're unique across modules and databases, so modules can live in separate databases, and an offline phone can create rows that sync later (J7).
2. **No foreign keys across modules.** A reference to another module's row is a plain ID, written `→ module.table` in the feature ERDs and drawn dashed in diagrams. The owning module's API validates it on write. Inside a module, normal foreign keys apply.
3. **Archive, don't delete**, for anything other modules point at: foods, recipes, people. An archived row stays readable so history and references keep working; it disappears from pickers and lists. Modules hear about it through an event (`catalog.food.archived`, …).
4. **Every row has `created_at` and `updated_at`** (UTC timestamps). They're left out of the diagrams.
5. **Amounts are in the food's base unit.** Each food has a `measure` of `g` or `ml`. Amounts are decimals in that unit (stored as whole thousandths, section 9); nutrition is per 100 of it. A food's average unit weight (1 egg = 50 g, B7) is only for showing about how many that is.
6. **Each module has its own settings** (household-level and per person) in its own tables, never in identity.
7. **Each module tracks its own schema version** and runs its own migrations, so modules can be upgraded independently.
8. **Every write is repeat-safe** when it carries an ID the caller chose: sending it twice has the same result as once. Workflows and event handling rely on this (section 12).
9. **Computed values aren't stored**, except where the PRD wants them frozen (day snapshots, F10; a batch's values at cooking, E4). Category ranges, recipe nutrition, stock totals and "cookable now" are computed on read. An adapter may cache them, but the cache is never the source of truth.
10. **No sentences cross a contract.** APIs, events and errors carry codes and typed parameters; the UI writes the words, in the reader's language (section 13).
11. **Every change a household can see publishes an event**, so open screens update (J8, section 12). Each module's contract tests check that every write publishes one.
12. **Edits are checked against what was read.** A write that changes an existing row carries the `updated_at` the caller read; if the row has changed since, the module refuses it with `changed_since_read` instead of overwriting the newer version (J8). This applies to edits of what the user typed (names, amounts, settings, recipes). Actions need no check: adding rows (a scan, a movement) and one-tap state changes (tick, open, freeze), which have their own rules.
13. **Every error is saved for 30 days** (J11). The host saves each one in `host_error` ([J](features/j-onboarding-and-hosting/erd.md#host_error)): its code, typed parameters, the IDs it was about and how often it occurred. A module's part is to refuse with a specific code and parameters that name the rows involved, so a person, or later the AI helper (K5), can tell what to put right.

## 7. Settings that flow down the food tree (B6)
Several modules store per-food settings that inherit from categories: average unit weight and density (catalog), and default nutrition (nutrition, B5b). Each module stores its values in its own table, keyed by food ID; any of them may be unset.

**Dates and shelf life don't flow down:** each product picks a named shelf life ([C](features/c-expiry-defaults/erd.md#working-out-a-default)). A minimum in stock doesn't pass down either.

Resolution, the same for every setting, always leaving out what a deleted category set (B18):
1. The food's own value, if set.
2. Otherwise the nearest category that sets it (fewest steps up the tree).
3. If two or more categories at that distance disagree, the one the household picked for this food and this setting (`catalog_inheritance_choice`). Density has no pick: categories that disagree give neither value, and the food uses the assumed density until one is typed on it (B8, B8a). Default nutrition has no pick either: each nutrient is resolved on its own, and if any is in conflict the food gets no default for any of them (B5b).
4. If they disagree and nobody has picked, the setting is shown as a conflict for the household to resolve (B11 lists it as a data gap). Until then the setting has no value.

Catalog provides `ancestors(food) → [(category id, distance)]` and owns the tie-break choices; the owning module applies the rule to its own values. The rule lives in a small shared library so every module applies it the same way.

## 8. Entities at a glance
Where each table is defined. Cross-module links are dashed.

```mermaid
erDiagram
  identity_household ||--o{ identity_person : has
  identity_user |o--o{ identity_person : "logs in as"
  catalog_food ||--o{ catalog_membership : "parent of"
  catalog_food ||--o{ catalog_barcode : has
  catalog_food ||..o{ stock_package : "product in"
  catalog_food ||..o{ nutrition_food_value : "values of"
  catalog_food ||..o{ recipes_ingredient : "used as"
  recipes_recipe ||--o{ recipes_step : has
  recipes_step ||--o{ recipes_ingredient : "puts in"
  recipes_recipe ||..|| catalog_food : "outputs"
  recipes_recipe ||--o{ recipes_cook : "made as"
  recipes_cook ||..o{ stock_movement : "deducts"
  recipes_cook ||..o| stock_package : "leaves"
  planner_entry ||--o{ planner_portion : has
  planner_entry ||--o{ planner_dish : "cooks"
  planner_dish }o..o| recipes_recipe : "made from"
  planner_entry }o..o| catalog_food : "serves"
  planner_portion }o..|| identity_person : "for"
  nutrition_snapshot_dish |o..|| planner_entry : "freezes"
  shopping_entry }o..o| catalog_food : "buys"
```

| Table | Module | Defined in |
|---|---|---|
| `identity_user`, `identity_credential`, `identity_session`, `identity_household`, `identity_person`, `identity_invite` | identity | [A](features/a-accounts-and-households/erd.md) |
| `catalog_food`, `catalog_product`, `catalog_membership`, `catalog_barcode`, `catalog_external_ref`, `catalog_household_settings`, `catalog_person_settings`, `catalog_inheritance_choice` | catalog | [B](features/b-foods/erd.md) |
| `nutrition_food`, `nutrition_food_value` (and `nutrition_nutrient`, built in) | nutrition | [B](features/b-foods/erd.md) |
| `stock_keep_stocked`, `stock_untracked_food` | stock | [B](features/b-foods/erd.md) |
| `stock_shelf_life`, `stock_food_shelf_life`, `stock_household_settings` | stock | [C](features/c-expiry-defaults/erd.md) |
| `stock_package`, `stock_movement`, `stock_shortfall`, `stock_unknown_scan` | stock | [D](features/d-stock/erd.md) |
| `nutrition_cook`, `nutrition_cook_value`, `nutrition_cook_group` | nutrition | [E](features/e-recipes-and-nutrition/erd.md) |
| `recipes_recipe`, `recipes_template`, `recipes_template_part`, `recipes_template_row`, `recipes_template_choice`, `recipes_ingredient`, `recipes_step`, `recipes_tag`, `recipes_container`, `recipes_cook` | recipes | [E](features/e-recipes-and-nutrition/erd.md) |
| `planner_slot`, `planner_entry`, `planner_dish`, `planner_portion`, `planner_household_settings`, `planner_person_settings`, `planner_slot_share`, `planner_skip` | planner | [F](features/f-week-planner/erd.md) |
| `nutrition_snapshot_day`, `nutrition_snapshot_person`, `nutrition_snapshot_dish`, `nutrition_snapshot_value`, `nutrition_snapshot_group`, `nutrition_snapshot_eaten`, `nutrition_household_settings` | nutrition | [F](features/f-week-planner/erd.md) |
| `shopping_entry` | shopping | [G](features/g-shopping/erd.md) |
| none | – | [H](features/h-today/erd.md) |
| `nutrition_person_settings`, `nutrition_target` (and `nutrition_guideline`, `nutrition_guideline_rule`, `nutrition_food_group`, built in) | nutrition | [I](features/i-targets-and-guidelines/erd.md) |
| `host_module`, `host_workflow_run`, `host_error`, `host_scanner_key`, `host_signing_key`; each module's `<module>_event` and `<module>_subscription` (section 12) | host, every module | [J](features/j-onboarding-and-hosting/erd.md) |
| `ai_provider`, `ai_household_settings`, `ai_suggestion` | ai | [K](features/k-ai-helpers/erd.md) |
| none of its own; adds fields to identity, catalog, stock, planner and nutrition tables, and `planner_household_settings` | several | [L](features/l-languages-and-regions/erd.md) |

## 9. Logical types
| Type | Meaning |
|---|---|
| `id` | UUIDv7 |
| `id → table` | a foreign key to a table in the same module |
| `ref → module.table` | the ID of a row in another module, no foreign key: `ref → catalog.food` means a row of `catalog_food` |
| `text` | UTF-8 string |
| `decimal` | exact decimal; amounts to 0.001 g/ml, nutrient values per 100 to 0.001 of their unit ([decision](decisions/nutrition-and-planning.md#2026-12-26-nutrient-values-are-stored-to-0001-and-calculated-unrounded)). An amount is held in code and storage as a whole number of thousandths (an integer, so sums and differences are exact); the HTTP API carries it as a JSON number in g or ml with at most 3 decimals, and refuses more |
| `int` | integer |
| `bool` | true / false |
| `date` | calendar date, no time zone |
| `timestamp` | instant in UTC |
| `enum(a, b)` | one of the listed values, stored as text |
| `json` | structured data the module validates itself |

## 10. Repository: one repo, modules you can take out
Gramstock is developed in **one repository**, so a change that crosses modules is one commit, one review and one test run. Every module is built so it can be **taken out and used on its own** without cloning the rest. People get the most from Gramstock by taking the parts they like and extending or changing them.

### Layout
```
gramstock/
  docs/                 PRD, ERD, decisions, features/, contributing/
  shared/               IDs, units, the inheritance rule (section 7), locale and formatting helpers: the only code every module's logic may use
  ui/                   shadcn/ui components and the Tailwind theme, shared by every module's screens: the only code their ui/ packages may use besides shared/
  modules/
    stock/
      contract/         oRPC routes, Zod schemas for API, events and export; storage port + its test suite;
                        generated OpenAPI and JSON Schema files
      src/              the module
      adapters/
        sqlite/         storage adapter, with its migrations
        postgres/
        memory/         in-memory adapter, for tests and for building on a module before a database exists
      ui/               the module's screens and components; messages/<language>.ts
      tests/
      README.md  LICENSE  CHANGELOG.md
    identity/ catalog/ recipes/ nutrition/ planner/ shopping/ ai/   (same shape)
    today/              the Home screen (H): ui/ only, which belongs to no module
  sources/              lookup adapters: open-food-facts/, usda-fdc/
  host/                 mounts the installed modules; auth, routing, events, migrations
  web/                  the reference app shell: navigation, sign-in, and the installed modules' ui/
  e2e/                  end-to-end tests: Playwright against the real host and web app (`bun run test:e2e`), and the script that draws the design pictures
  deploy/               container image, compose file, upgrade notes
```

### Rules that keep modules separable
1. **A module folder is complete on its own:** its contract, code, adapters, UI, tests, README, licence and changelog all live inside it. Copying the folder gives you everything.
2. **Modules only use each other's contracts**, never each other's code. A module may depend on `shared/` and on another module's `contract/` package, and nothing else in the repo; its `ui/` package may also use the shared `ui/`, and no other part of a module may. A check in CI fails the build if a module imports another's internals.
3. **Optional dependencies have fallbacks** (section 5), so a module works with only its required dependencies installed.
4. **Each module is tested alone.** CI installs each module from its built package, with only its required dependencies and fakes for the rest, and runs its tests. Every storage adapter runs its module's storage test suite.
5. **Each piece is published as its own package** with its own semantic version: the module, each storage adapter, the contract, and the module's UI package. Breaking a contract means a new major version of that module only.
6. **The UI is split the same way.** Each module ships its own screens in `ui/`; `web/` is only a shell that shows the screens of the installed modules. A pantry app is the shell + catalog UI + stock UI.
7. **A source adapter imports only `shared/`.** What it suggests crosses in a type from `shared/` (such as `shared/src/barcode-lookup.ts`), the host carries it, and a screen shows it; it never imports a module and never writes to one. The boundary check enforces it.

### Taking a module out
| To… | Do this |
|---|---|
| use it as it is | install its package and an adapter, e.g. stock + stock-postgres |
| change it | copy its folder (or download just that folder from GitHub), or split it into its own repo with its git history (`git subtree split`). Rule 1 makes either work. |
| replace a layer | write a new adapter, backend or UI against the module's `contract/`; its test suite tells you when it's done |
| extend Gramstock | add a new module (e.g. prices) with its own tables that point at catalog foods by ID and listen to their events. No existing module changes. |

A module may later move into its own repo if it gets its own maintainers. Until then it stays here.

## 11. Type safety
Every language and tool in the project is **strongly and statically typed**, and nothing that crosses a contract is typed by hand. The language is **TypeScript everywhere**, in strict mode: host, modules, storage adapters, UI, data-building scripts and tests. The aim: a mismatch between two modules, or between a backend and a UI, fails the build instead of failing in use.

A type system only protects code inside one program. Between modules, the UI and the backend, the database and the code, or Gramstock and Open Food Facts, data travels as untyped bytes. So the project closes those gaps with **one source of truth per boundary, the same types on both sides, and validation where data arrives**.

### Contract-first, with types inferred from the contract
1. **Each module's `contract/` is a TypeScript package, written before the code.** It declares the module's routes with **oRPC** (contract-first mode) and every input, output, event and export file with **Zod** schemas. TypeScript types are inferred from the schemas, so there is no separate types file to keep in step.
2. **The server implements the contract** (`implement(contract)`): a missing route or a wrong input or output type is a compile error.
3. **Callers use the contract package directly:** other modules and the UI get a typed client from it. Renaming a field breaks the build of every caller in the repo.
4. **The same Zod schemas validate at runtime** (see below), so the checks at build time and at runtime can't disagree.
5. **For other languages,** the build generates an OpenAPI 3.1 file per module (`@orpc/openapi`) and JSON Schema for events and export files (Zod's built-in conversion). These files are **generated, never edited**; CI regenerates them and fails if they differ from what's committed.
6. **Every tool is pinned** to an exact version, so the same contract always gives the same output.
7. **No barrel files.** A package's `exports` name its files, and code imports from the file that defines what it uses; lint rejects `export *` barrels.

### Types that catch Gramstock's likely bugs
| Rule | Prevents |
|---|---|
| **A distinct ID type per table** (`FoodId`, `PackageId`, `PersonId`), all UUIDs underneath | passing a recipe ID where a food ID belongs |
| **Amounts carry their unit** (`Grams`, `Millilitres`; nutrients in their own unit); converting needs density, explicitly | adding ml to g, or per-100 g values to totals |
| **`date` and `timestamp` are different types**; household-local dates are built only with the household's time zone | off-by-one-day bugs around midnight and day-end snapshots |
| **Closed enums** with exhaustive handling: adding a value (a new entry kind) breaks every `switch` that misses it | silently ignored new cases |
| **Nullability is explicit**; no implicit null, `any` or dynamic types; compilers and checkers run in their strictest mode, with warnings as errors | null crashes and unchecked data |
| **Ranges are a type** (`{min, avg, max}`), not three loose numbers | mixing a range's ends, or treating a range as exact |
| **A nutrient value is `Known(range)`, `AtLeast(range, could_add, missing)` (E6) or `Unknown(missing)`**, never a number that might be zero | treating an unknown value as 0, and judging a guideline on it |
| **Each entry kind is its own type** (`CookEntry`, `FromBatchEntry`, `FoodEntry`), not one shape with optional fields | an entry with both a recipe and a food set |

These are defined once, as Zod schemas in the contracts and in `shared/` (IDs and units as branded types with `.brand()`), so every module uses the same ones.

### Validation where data arrives
Types vanish at runtime, so data is checked at every point it enters a program, with the contract's Zod schemas:
- incoming API requests (server) and, in tests, outgoing responses
- events, when received
- imported export files (J4)
- data from Open Food Facts, USDA and the built-in data files
- configuration at startup (the app refuses to start with a bad setting)

Invalid data is rejected with an error naming the field; it's never passed on half-checked.

### Storage
- **Queries are typed with Drizzle ORM.** Each adapter declares its tables once in TypeScript (a SQLite schema in `adapters/sqlite/`, a Postgres one in `adapters/postgres/`); the query types and the migrations (drizzle-kit) are both generated from that schema, so they can't drift apart. A renamed column breaks the build of every query that uses it.
- Each adapter runs its module's storage test suite against a real database in CI. Each module has its own migrations (`adapters/sqlite/drizzle/`, made by drizzle-kit) and its own record of which ran (`<module>_migrations`); the host applies them on start and records each module's contract version and applied-migration count in `host_module`.
- A SQLite adapter is given its Drizzle database, with foreign keys on, and runs its transactions through the shared `Serializer` of that connection (decisions/architecture.md). The catalog's suite also passes on Node.js with better-sqlite3 (`modules/catalog/tests/sqlite-on-node.test.ts`), so the adapters aren't tied to Bun.

### Catching contract changes
- **Breaking-change check:** CI compares each module's generated OpenAPI file with its last release using **oasdiff**. A breaking change (a removed field, a narrowed type, a new required field) fails unless the module's major version goes up.
- **Everything in the repo builds against the current contracts** in the same CI run, so a provider and its callers can't drift apart inside the project.
- **Contract tests:** each module's server is tested against its own contract with every response validated by its Zod schema, so the code can't quietly differ from the spec it publishes.

### Toolchain
| Job | Tool |
|---|---|
| Language and compiler | **TypeScript 7**, with `strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `noImplicitOverride`, `noPropertyAccessFromIndexSignature`. The web app's build skips libraries' own type files ([decision](decisions/architecture.md#2027-01-01-the-web-apps-build-doesnt-check-libraries-type-files)) |
| Lint | **oxlint** with **oxlint-tsgolint** (type-aware, runs on TypeScript 7), with typescript-eslint's `strict-type-checked` rules listed explicitly: bans `any`, every type assertion (`as`, except `as const`) and non-exhaustive `switch`es; warnings are errors; an exception to the `as` and `any` bans needs a written reason on its line |
| API contracts, servers, clients | **oRPC** (contract-first) |
| Schemas and runtime validation | **Zod 4** |
| OpenAPI and JSON Schema output | `@orpc/openapi`, Zod's JSON Schema conversion |
| Breaking-change check | **oasdiff** (GitHub Action) |
| Storage | **Drizzle ORM** and drizzle-kit; SQLite through Bun's built-in `bun:sqlite`. An adapter receives its Drizzle database from the host, so it also works with a Node.js SQLite driver |
| Runtimes | **Bun** for the host, modules, adapters and scripts; **Node.js** (Active LTS at pin time) for the Next.js web app. `shared/` and contracts work on both |
| Tests | **`bun test`** (backend: unit, storage, contract), **Vitest** (web app), **Playwright** (end-to-end, also in the pseudo-locales) |
| Development environment | **Varlock**: the dev scripts read their settings from `.env.schema` |
| Host HTTP server | **Hono** on Bun, mounting the modules' oRPC handlers |
| Charts | **Recharts** ([decision](decisions/architecture.md#2026-12-31-charts-are-drawn-with-recharts)) |
| Components and styling | **shadcn/ui** (style `radix-nova`, on Radix UI; its source is copied into the shared `ui/` package) and **Tailwind CSS 4**, with logical (start/end) classes so right-to-left works |
| Reference web app | **Next.js** (React) with server-side rendering; **TanStack Query** for fetching and refetching, through the oRPC client |
| Messages and formatting | **i18next** with **i18next-icu**: ICU messages in typed message files, checked down to their parameters; built-in `Intl` for formats; translation platform later (L14) |
| Packages and boundaries | **Bun workspaces** with isolated installs (dependencies a module hasn't declared can't be imported), package `exports` (other modules' internals can't be imported), **dependency-cruiser** (modules may use only `shared/` and other modules' contracts) |

**To check when the build starts:**
- TypeScript 7's programmatic API isn't stable yet. Tools that need it may require TypeScript 6 underneath; pin versions that work together. oxlint's type-aware engine runs on TypeScript 7 itself, so lint needs no second compiler.
- Check oxlint's rule list against typescript-eslint's `strict-type-checked` preset, and extend the no-string-literals-in-markup rule (section 13). It is oxlint's `react/jsx-no-literals`, which catches text between tags but not attributes such as `title`, `alt` and `aria-label` (checked 2026-12-21).
- Zod 4 to OpenAPI works for the catalog and stock contracts (paths, query and path parameters, defaults, `uuid` and `date-time` formats), with two rules it needs: a void result is `z.null()` (`z.void()` converts to nonsense), and the shared error union is referenced, not inlined (`commonSchemas`, output side). Inspect each new module's generated file when its routes are written.
- Drizzle 1.0 is used as a release candidate (1.0.0-rc.6), pinned exactly; move to 1.0 final when it is out. Its migrations are one folder each (`drizzle/<timestamp>_<name>/migration.sql` and `snapshot.json`).
- drizzle-kit, oRPC and the lint and boundary tools work under Bun's isolated installs. Next.js does too (next bullet).
- Next.js 16.5.3 on Node.js renders each module's `ui/` package under Bun's isolated installs, with `transpilePackages` for the workspace packages (checked 2026-12-21). It is made installable with its built-in `app/manifest.ts`, which needs no service worker; offline use and push would need one (Serwist 9.6.0 supports Next.js, *unverified*). Chrome offers a true install only over HTTPS or on localhost.
- The camera needs a secure origin, so phones reach the web app through Caddy with a local certificate by default (J9, [decision](decisions/product.md#2026-12-22-phones-reach-gramstock-over-https-with-a-local-certificate-by-default)). Check on real phones that Chrome on Android and Safari on iPhone trust a certificate authority the person installs, and write the exact steps for the setup page from what they show.
- Check `Intl.Locale` week info support in the target browsers; fall back to CLDR data from a pinned package if it's missing.

### Tools and scripts
Build scripts, data-building scripts (the guideline, nutrients) and tests are written in the project's typed languages, not shell. Configuration and data files (YAML, JSON) are validated against a schema in CI.

## 12. Running across processes: events, request context, workflows
In the default host every module runs in one process. A host may run modules as separate services, and someone may run a Gramstock module next to their own code. The mechanisms below work the **same way in both setups**, so module code never knows which one it's in, and the multi-process setup isn't an untested special case.

The choices rest on a few facts: the load is tiny (a household makes a few hundred changes a day), self-hosting must not need extra servers, modules must be usable outside Gramstock with plain HTTP, there is one maintainer, and silently wrong data is the worst failure. The reasoning and the options weighed are in [decisions/architecture.md](decisions/architecture.md).

### Events: saved with the change, fetched by the receiver
1. **Outbox.** Each module saves its events in its own `<module>_event` table **in the same transaction as the change**, so a crash can never save a change and lose its event.
2. **Fetched by the receiver.** Each module offers `GET /events?after=<event id>` (with an option to hold the connection open for new events). A receiver stores the last event it handled per source module in its own `<module>_subscription` table, and catches up from there after being down, restarted or upgraded. A module installed later can read back through the events still kept (rule 7).
3. **In one process,** the host reads the same tables and hands events to the receivers directly. No other transport exists by default. The host's own `GET /events?after=&limit=` merges the events of every installed module in ID order, for clients and for the live stream.
4. **Short events.** An event says what changed, not the new state: `{ type: "stock.package.changed", subject: <package id> }`. A receiver that needs more fetches the current state through the typed API. This keeps the event contracts small and makes duplicates and out-of-order delivery harmless.
5. **CloudEvents envelope:** `id` (UUIDv7, which also orders them), `source` (module), `type`, `subject`, `time`, `specversion`, and the short `data`, a flat map of strings. Each module's event types are a Zod union in its contract, with a generated JSON Schema (`events.schema.json`); a contract test checks that every write publishes its event (rule 6.11). A repeated request that changes nothing publishes nothing.
6. **Receivers are repeat-safe.** Delivery is at least once; handling an event twice must change nothing.
7. **Kept for 30 days.** Each module deletes its events older than 30 days. A receiver that was down longer, or a module installed later, can't replay what's gone: it fills itself in from the module's API first, then follows events from the newest one. Each module's README says how.
8. **Later, if wanted:** webhooks (push) built on the same tables, or a provider feeding the tables into a message broker behind the host. Neither changes a module.

| Table (in every module that publishes or receives events) | Fields |
|---|---|
| `<module>_event` | `id` (UUIDv7), `type`, `subject`, `data` (json), `occurred_at` |
| `<module>_subscription` | `source_module`, `last_event_id` |

### Request context: signed short-lived tokens
1. **One typed context.** `shared/` defines `RequestContext`: user, person, locale, time zone, role, and permissions (e.g. `stock:read`, `planner:write`). The user and person can be null: the scanner app has neither, and a job of the host's acting as an organiser without a login has no user ([decision](decisions/architecture.md#2026-12-31-a-request-context-can-be-without-a-person)). Every module handler receives it and checks its role and permissions itself.
2. **In one process,** the host turns the session cookie into the context, with the person's role as it is at that moment, and passes it directly. Without a valid session every route answers `401`, except signing in and reading or accepting a link (A1, A2); the live stream checks its session again while it is open. The cookie can't be read by scripts, isn't sent with another website's requests, and is sent only over HTTPS when the instance's address is HTTPS; a change sent from another website is refused. **Jobs of the host's own** (the day-end snapshot, work at startup) have no session and act as the organiser longest in the household. **Development mode** (`GRAMSTOCK_DEV_MODE=1`), where every request is made by one fixed person with every permission, is for tests ([decision](decisions/architecture.md#2026-12-31-development-mode-is-for-tests-only)).
3. **Across processes,** the host puts the same context in a **signed token** (JWT) that expires after **5 minutes**. Modules verify it with the host's **public** key, which the host publishes; they never hold a secret, so a module can't create tokens. Exactly one signing algorithm is accepted (EdDSA), using a well-tested library. After checking the signature the claims are validated with the same Zod schema as the in-process context.
4. **Module-to-module calls** made for a user (planner asking nutrition for portions) pass the user's token on. Calls a module makes for itself (the day-end snapshot) use a token the host issues for that module, limited to what the job needs.
5. **Permissions enforce product rules:** the ai module gets read-only permissions, so "AI only suggests" (K) holds even if its code is wrong.
6. **Key rotation:** the host publishes the old and new public keys side by side during a changeover.
7. **Later:** full OAuth 2 for outside apps builds on the same tokens.

Removing a member takes effect at once in one process, and within 5 minutes across processes, when their last token expires.

### Workflows: repeat-safe steps, retried forward
Twelve actions span several modules: **cooking** (F8), **logging a meal by name or from a template** (F15), **undoing a cook** (F8a), **eating** a meal of leftovers or a food, **undoing that**, **planning a meal from a template** (F14), **removing such a meal**, **putting shopping away** (G5), **changing a food's measure** (B14), **purging a household**, the **day-end snapshot** (F10), and **correcting a past day** (F10a). They can't be one database transaction, because each module has its own storage.
1. **The ID comes first.** The workflow's subject ID (the cook, the household, …) is created before any step runs, and every step carries it, so repeating a step does nothing (rule 6.8).
2. **A saved record** (`host_workflow_run`, see [J](features/j-onboarding-and-hosting/erd.md)) notes which steps are done. On failure, and on every host start, unfinished runs are retried **forward** until every step is done.
3. **No automatic undo steps.** None of them can fail for a business reason once it has written something: a measure change makes all its checks before its first write, a cook checks the recipe and the planned meal first and then starts with the one step that can still refuse (its deductions, when a package changed since they were confirmed), and the rest only add or delete. Failures are only technical (a crash, a restart), so retrying forward is always right.
4. **The day-end snapshot** has no scheduler service: the host checks each household's time zone, and snapshots are keyed by date, so a run missed while the server was off simply runs at the next start.
5. **All workflow code lives in one place in the host.** There is no workflow interface yet; one will be designed when someone wants to plug in an engine such as Temporal, so it's shaped by a real need rather than a guess.

| Workflow | Steps (each repeat-safe) |
|---|---|
| Cook | recipes checks that the whole cook can be done, and planner that the meal it names can be marked (else refuses), and nutrition works out the batch's values (E4) → stock applies deductions and shortfalls (else refuses, and nothing is written) → recipes records the cook → nutrition saves the values → stock adds leftovers → planner marks the meal cooked, with who ate → for a meal of a saved day, nutrition updates who ate (F10) |
| Log a meal by name or from a template | recipes makes the meal's recipe and dish → the cook workflow, which puts the meal on the plan, if someone ate some; a meal of up to six days back is added as a correction is, and for a saved day nutrition adds it with today's values (F10a). Seven days back is refused before anything is written. If the cook is refused, recipes deletes the recipe again and the run ends |
| Undo cook | stock checks undo is allowed (else refuses with the reason) → stock reverses deductions and removes leftovers → planner returns the meal to planned, or removes one that logging put there → recipes deletes the recipe and dish of a meal that logging made, unless its meal stays → nutrition deletes the batch's values → recipes marks the cook undone |
| Eat | planner checks the meal can be marked eaten and says what of which food → stock plans the draw (else refuses a package past its date that wasn't agreed to) → stock applies it (else refuses, and nothing is written) → planner marks the meal eaten → for a meal of a saved day, nutrition updates who ate (F10) |
| Undo eating | stock checks undo is allowed (else refuses) → stock reverses the deductions → planner returns the meal to planned |
| Plan a meal from a template | planner checks the day, slot and people, and recipes the template and its foods (else refuses) → recipes makes the bowl's recipe and dish → planner adds the meal. If the planner refuses only then (the day has passed, or its slot is gone), recipes deletes the bowl again and the run ends |
| Remove a meal from a template | planner removes the meal (else refuses, and nothing is written) → recipes deletes the bowl's recipe and dish |
| Put shopping away | for each checked entry: stock adds the package → shopping marks it put away |
| Change measure | every installed module reports whether it refers to the food (any reference refuses, with the list) → nutrition converts the food's values with its density (B8a) → catalog changes `measure` |
| Day-end snapshot | for each day that has ended and isn't saved, oldest first: planner stores the day's automatic portions → planner sends the day's entries → nutrition stores the snapshot → nutrition deletes cook values no longer needed (E) |
| Correct a past day | planner checks the change (else refuses) and stores it: a meal added, changed or removed, or a skip added or ended → nutrition corrects the snapshot, valuing an added meal now (F10a) → recipes deletes the recipe and dish of a removed meal from a template (F14) or logged by name (F15). Stock isn't touched |

**The phone scanner (D17)** is the host's own, beside the modules: it calls catalog and stock through their contracts and owns only its key (`host_scanner_key`). A scanner app posts `{"content": barcode}` to `POST /scanner/scans?key=<key>`; other fields are ignored. The key works for that route alone, and the host keeps it out of its logs. `POST /scanner/address` makes a new key, for an organiser, and `GET /scanner/address` says when the key in use was made. `PUT /scanner/mode` sets the household's mode, `GET /scanner` returns the mode, the scan-ins waiting for a date or amount (the others are added at once) and the latest results, and `DELETE /scanner/waiting/{id}` drops one once it's added or skipped. Scans are handled one at a time, and all of this is in memory. A scan screen asks once a second. Bodies must be `application/json`, so another website's page can't send one without the host's leave. The shapes are in `shared/src/scanner.ts`.

### Live updates to the UI (J8)
Built on the events above; no extra tables.
1. **One stream per open app.** The host serves `GET /live`, a server-sent events stream of the events of every installed module, refused unless the request context may read them. It sends `ready` first (the cursor as its ID, and whether it continued from the one the screen sent), then each event as a message with its event ID, and a comment line when quiet so nothing in between closes the connection. The host looks for new events once a second (the same read as `GET /events`), so a change shows within a few seconds. The web app serves the stream to the browser at its own address, `/api/live`, with every other API call (one address for a phone).
2. **The UI refetches what it shows.** Events are short (type and subject), so any event marks every active query stale (events within 100 ms count once) and TanStack Query fetches them again through the typed API. No state travels in the stream.
3. **Catching up.** A browser reconnects by itself and sends the last event ID it saw as `Last-Event-ID`; one that opens a new connection sends it as `?last_event_id=`. The host continues from it (`resumed: true`). With none, or one older than the events are kept (30 days), `ready` says `resumed: false`, the stream starts from now, and the UI fetches everything again. While not connected, the UI shows that it isn't live.
4. **Forms aren't overwritten.** A form or settings page keeps the version it was opened with (rule 6.12) and compares it to the latest read after each refetch. If the row changed, it shows "changed since you opened it" and offers to reload; saving anyway still sends the opened version, so the module refuses it. What was typed is kept until then.
5. **Across processes,** the host follows each module's `GET /events` and forwards to the streams. Module code is the same in both setups.

## 13. Languages and regions
Gramstock is built for households anywhere, so every module follows these rules from the first line of code. Requirements are in [L](features/l-languages-and-regions/prd.md); the fields they add are listed in [its ERD](features/l-languages-and-regions/erd.md).

1. **Codes, not text, in every contract.** Errors, data gaps, flags, accuracy notes and event payloads are a code plus typed parameters, defined as a Zod discriminated union in the module's contract, so a new code breaks every UI `switch` that misses it. Error responses carry the code and parameters, never only an English message.
2. **Every user-facing string lives in a message file**, in the module's `ui/messages/<language>.ts`: a TypeScript object written `as const`, so i18next's types read the message text. A missing message, a wrong key or a wrong or missing parameter is a compile error, like any other type error. Messages use ICU plurals and selects, never strings glued together. Each module's UI package puts its messages in its own i18next namespace and makes its translate function per request and locale (`catalogMessages(locale)`), never from global state.
3. **Formatting uses `Intl`** (numbers, units, dates, lists, plural rules, collation, week info), with the person's locale from the request context. No hand-written formats. Amount fields parse the locale's decimal separator.
4. **One meaning per stored value:** g/ml, kcal, salt, carbohydrate excluding fibre, UTC timestamps, household-local dates. Conversions happen on display (kJ) or in source adapters on the way in (US carbohydrate, sodium).
5. **Built-in reference data is identified by codes** and translated in message files, so a new language needs no migration.
6. **Text is UTF-8 and stored as typed** (normalised to NFC). Search folds case and accents in the adapter (L12).
7. **Layout uses logical directions** (start/end, not left/right), so right-to-left languages work. Icons that point a direction mirror.
8. **CI enforces it:** a lint rule rejects string literals in UI markup; every message in the source language (English) must exist; the UI's end-to-end tests also run in a **pseudo-locale** (accented, 40 % longer text) and a **right-to-left pseudo-locale**, so hard-coded text, cut-off labels and broken mirroring fail the build. Other languages may be incomplete: a missing translation falls back to English and the coverage is reported.
9. **Request context carries the locale** (`RequestContext` gains `locale`), so module-to-module calls use the person's language.

## 14. Open questions
None at the moment. Feature-specific questions are in each feature's `erd.md`.
