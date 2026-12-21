# Decisions: Architecture

Modules, contracts, typing, events, request context, workflows and live updates. The design itself is in the [ERD](../erd.md). Part of the [decisions log](README.md). Newest first.

---

## 2026-12-21: The request context carries the household's time zone
- **Decision:** `RequestContext` has a `time_zone` field (an IANA name), next to `locale`. A module that needs "what day is it for this household" (stock: overdue, expired, today + shelf life) builds the date with `localDateOf(now, context.time_zone)`.
- **Alternatives:** each module asks identity for the household when it needs the zone (a live dependency of every module on identity, which the signed-context decision avoids); each module stores its own copy of the zone (two sources of truth); using UTC dates (wrong around midnight for every household away from UTC, the bug the date types exist to prevent); the caller sends "today" with each request (a client's clock decides what is expired).
- **Why:** the docs say identity stores the zone because several modules need it, but gave no way for them to read it. The context already travels with every call, in one process and across processes, and is validated by one schema, so the zone reaches every module the same way the language does.
- **Given up:** a household that changes its time zone keeps the old one in tokens issued before the change, for up to 5 minutes. The context grows by one field that modules not using dates ignore.
- **Affects:** C, D (expiry), F (planner days, day-end snapshots); [erd.md](../erd.md) sections 11 and 12; `shared/`.

---

## 2026-12-21: No barrel files; import from the file that defines the thing
- **Decision:** no file exists only to re-export others (`index.ts` with `export * from …`). Code imports from the defining file, and a package's `exports` point at its files (`shared` exports `"./*": "./src/*.ts"`, so `@gramstock/shared/amounts/gram`). Lint enforces it with oxlint's `oxc/no-barrel-file` at threshold 0.
- **Alternatives:** one public `index.ts` per package (the first version of `shared/`), which keeps import paths short and gives each package a single place that says what is public.
- **Why:** decided by the user: a barrel mostly saves developers typing, and most imports are now written by AI agents or IDEs, so the saving is small. What a barrel costs stays: it hides where code lives, makes importers load every file behind it, and makes import cycles easier to create. The ERD's boundaries don't depend on it: they are enforced by package `exports` and dependency-cruiser on whole packages, and `shared/` is meant to be used in full.
- **Given up:** a single list of what a package offers, and shorter import lines. oxlint's rule only catches `export *`; a file of named re-exports isn't detected, so review checks for it. Contract packages (ERD section 11) take the same rule when they are written: their `exports` name files.
- **Affects:** [contributing/code.md](../contributing/code.md#imports-and-exports), [erd.md](../erd.md) section 11, `shared/`.

## 2026-12-21: No type assertions and no `any`, except with a reason argued case by case
- **Decision:** the lint rules ban `any` and every type assertion (`as T`, `<T>x`, `as unknown as T`). `as const` is allowed. An exception is a lint-disable comment for that one rule on that one line, with a reason after ` -- ` of at least 20 characters; a test fails on a directive that names no rule, covers more than a line or has no reason, and lint fails on one that no longer suppresses anything.
- **Alternatives:** typescript-eslint's usual setting (allow assertions, ban only unsafe ones, which is what the first version of the rules did); allow assertions in tests; a ban with no way to make an exception.
- **Why:** decided by the user: in their experience `as` and `any` are mostly a way to avoid typing a project properly, and Gramstock's whole design (ERD section 11) rests on the compiler catching mismatches. A value that must be a `Grams` should become one by passing through its schema, not by being declared one. The first cast in the code, in generic amount arithmetic, was replaced by a factory (`makeUnit`) that builds each unit's results through its schema, which also added a check that a sum stays under the maximum amount.
- **Given up:** a little more code in places (a factory taking the unit's schema, instead of one generic function over `Amount`) and the occasional case where TypeScript can't express a true fact. Those cases take an exception with a written reason, which a reviewer reads.
- **Affects:** [contributing/code.md](../contributing/code.md#types-erd-section-11), [erd.md](../erd.md) section 11.

## 2026-12-20: Amounts are whole thousandths inside and JSON numbers on the wire
- **Decision:** an amount in g or ml is held in code and storage as a **whole number of thousandths** (1.3 L is 1300 ml, held as 1300000), so the 0.001 precision of ERD section 9 is exact. The HTTP API carries it as a **JSON number in g or ml with at most 3 decimals** and refuses any other (`too_many_decimals`), never rounding it. The conversion happens in one place, `shared/`.
- **Alternatives:** thousandths in the API too (exact end to end, but `1300` for 1.3 g is easy to misread and awkward for outside clients); decimal strings on the wire (exact, but clumsy for curl and other languages); plain floating-point numbers everywhere.
- **Why:** decided by the user. Floating point gives 0.1 + 0.2 = 0.30000000000000004 and 1 − 0.9 = 0.09999999999999998 (checked in Bun 1.3.13), and the stock rules add and subtract amounts all day (D8). Integers make sums and differences exact and compare with `===`; a JSON number keeps the API easy to read and call.
- **Given up:** a conversion step at the edge, and a request such as `0.0005` is refused rather than rounded. Amounts stay below 10⁹ g or ml so thousandths stay whole numbers JavaScript holds exactly. Nutrient values may need more than 3 decimals; they are decided when the nutrition module is built.
- **Affects:** every amount in a contract; [erd.md](../erd.md) sections 6 and 9.

## 2026-12-20: Lint with oxlint and its type-aware engine instead of typescript-eslint
- **Decision:** linting uses **oxlint** with **`oxlint-tsgolint`** for the rules that need types, warnings treated as errors. The rule set is the type-aware and strict rules of typescript-eslint's `strict-type-checked` preset (no `any`, no unsafe casts, exhaustive `switch`es, no floating promises), written out explicitly in the oxlint configuration because oxlint has no preset of that name. Type-checking and type-aware linting both run on TypeScript 7, so there is one compiler version.
- **Alternatives:** typescript-eslint (`strict-type-checked`), which at the pin date (8.76.0) supports only TypeScript below 6.1, so it would need TypeScript 6 for linting while 7 type-checks; TypeScript 6 for everything; Biome (its type-aware rules are less complete, *unverified*).
- **Why:** decided by the user. tsgolint runs on TypeScript 7's native compiler, so it needs no second compiler. It implements 61 of the 63 typescript-eslint type-aware rules it targets, including every `no-unsafe-*` rule, `switch-exhaustiveness-check`, `strict-boolean-expressions` and `no-floating-promises` (checked 2026-12-20, [tsgolint README](https://github.com/oxc-project/tsgolint)), and is much faster. Both are MIT.
- **Given up:** typescript-eslint's larger plugin ecosystem and its named presets, so the rule list is kept by hand and compared with typescript-eslint's preset when either changes. The two rules tsgolint lacks (`naming-convention`, `prefer-destructuring`) are not used. How to enforce "no string literals in UI markup" (ERD section 13) is *unverified*: oxlint's support for ESLint plugins was alpha at the pin date, so it is checked when the web app is built.
- **Affects:** [erd.md](../erd.md) section 11; [contributing/code.md](../contributing/code.md#types-erd-section-11).

## 2026-12-20: Bun installs packages, with isolated installs set explicitly
- **Decision:** the workspace uses **Bun's package manager** (`bun install`, Bun workspaces) instead of pnpm, with the **isolated linker** set in `bunfig.toml` (`[install] linker = "isolated"`), so a package can import only the dependencies it declares. Package `exports` and dependency-cruiser keep the other boundary rules as before.
- **Alternatives:** pnpm (the earlier choice), whose strict `node_modules` blocks undeclared imports by default; Bun's default hoisted linker.
- **Why:** decided by the user: the backend already runs on Bun, so one tool installs, runs and tests it. Bun's isolated installs block undeclared imports the way pnpm does (checked 2026-12-20, [Bun docs](https://bun.com/docs/pm/isolated-installs)). Bun's docs describe when isolated is the default differently on different pages, so it's set explicitly rather than relied on.
- **Given up:** pnpm's longer record with large workspaces. Bun's docs warn that some packages assume a flat `node_modules` and may break under isolated installs; whether Next.js works under it is *unverified* until the web app is set up. Checked when the workspace was built: the lint, type-check and boundary tools work. Only transitive dependencies are blocked: the root's own dev dependencies (the tools) stay visible to every package, so dependency-cruiser's `not-to-unresolvable` rule and review catch those.
- **Affects:** [erd.md](../erd.md) section 11; supersedes the pnpm part of "Contracts as oRPC + Zod TypeScript packages", below.

## 2026-12-20: The backend runs on Bun with `bun test` and `bun:sqlite`; the web app runs on Node.js with Vitest; Playwright end to end
- **Decision:** the host, the modules, their storage adapters and the data-building scripts run on **Bun**, and their unit, storage and contract tests use **`bun test`**. The SQLite adapters use Bun's built-in **`bun:sqlite`** through Drizzle (`drizzle-orm/bun-sqlite`, checked 2026-12-20, [Drizzle docs](https://orm.drizzle.team/docs/connect-bun-sqlite)). A storage adapter **receives a Drizzle database from the host** and never opens a connection itself, so a module taken out of Gramstock can be used on Node.js with another Drizzle SQLite driver (such as better-sqlite3). The Next.js web app runs on the **Node.js Active LTS** release and its tests use **Vitest**. End-to-end tests, including the pseudo-locale and right-to-left runs (ERD section 13), use **Playwright**. `shared/` and the `contract/` packages are used by both sides, so they use nothing specific to either runtime.
- **Alternatives:** Node.js everywhere, with better-sqlite3 or `node:sqlite` and Vitest for all tests; Bun with Vitest run under Bun (support *unverified*); Bun for the web app too; Deno; Jest or Cypress.
- **Why:** decided by the user, who prefers Bun for the backend and finds `bun test` much faster than Vitest. `bun:sqlite` is built in, so there's no native driver to install. Vitest normally runs on Node.js, where `bun:sqlite` doesn't exist, so the backend's storage tests would have no real driver under it; `bun test` runs them on the same runtime as production. Passing the database in keeps the ERD's rule that a module can be taken out and used on its own (section 10) without forcing Bun on whoever takes it. Playwright can run several browser contexts in one test, which the live-update tests need (two phones in one household), and emulates phones.
- **Given up:** two runtimes and two unit-test runners to learn and pin. Self-hosting runs Bun for the API and Node.js for the web app (still one container). Bun is less widely deployed than Node.js, so some hosting providers may know it less well. That the same adapter code works with both `bun:sqlite` and better-sqlite3 is expected from Drizzle's shared SQLite layer but *unverified* until the first adapter is built.
- **Affects:** [erd.md](../erd.md) sections 2 (storage) and 11, [contributing/code.md](../contributing/code.md#tests).

## 2026-12-20: The host serves HTTP with Hono
- **Decision:** the host's HTTP server is **Hono**. It mounts each installed module's oRPC handlers and serves the event stream for live updates (J8). It is separate from the Next.js web app (`host/` and `web/` stay apart, ERD section 10).
- **Alternatives:** Node's own HTTP server with oRPC's Node adapter; Express or Fastify; serving the module APIs from Next.js route handlers.
- **Why:** decided by the user. Serving the APIs from Next.js would tie every module to the reference web app, when the APIs must work for any client and without the UI.
- **Given up:** one more dependency than Node's own server, and a second process to run beside the web app.
- **Affects:** [erd.md](../erd.md) sections 2, 11 and 12 (the host).

## 2026-12-20: The reference web app uses Next.js with server-side rendering, and TanStack Query
- **Decision:** `web/` and each module's `ui/` are React, served by **Next.js** with server-side rendering. Data in the UI is fetched and cached with **TanStack Query**, through oRPC's typed client. Next.js's server is a client of the module APIs like the browser is: it never reads storage, and no Next.js server code bypasses a module's contract. No React Native code is written, but UI code keeps what a native app could reuse (contract clients, query hooks, formatting, messages) apart from web-only components.
- **Alternatives:** React with Vite as a client-only app (the earlier proposal); Svelte or Solid; other ways to fetch, such as plain oRPC calls with hand-written caching.
- **Why:** decided by the user: server-side rendering, and React keeps a later React Native app possible without writing one now. TanStack Query fits live updates (J8), which work by marking the data behind a screen stale and fetching it again.
- **Given up:** Next.js is a larger framework than a client-only Vite app, and its own server features that read data directly can't be used, because the UI may only talk to the APIs (ERD section 2). The web app needs a running Node.js server rather than static files. vite-plugin-pwa doesn't apply, so installing as a web app needs a Next.js-compatible approach. Native apps stay out of scope ([PRD section 7](../prd.md#7-out-of-scope-for-now)); keeping code reusable for one is a guideline, not a promise.
- **Affects:** [erd.md](../erd.md) sections 2 and 11, [reuse.md](../reuse.md#libraries), J8, L (messages and formatting in the UI).

## 2026-12-19: Every screen updates live; saving over a newer version is refused
- **Decision:** every open screen shows household changes within a few seconds, at launch (J8), not only the shopping list (G1). The host streams the household's short events to the UI, which refetches what it shows. An edit carries the `updated_at` it read and is refused with `changed_since_read` if the row changed since; one-tap actions (scan, tick, open, freeze) aren't checked.
- **Alternatives:** live only for the shopping list, with pull-to-refresh elsewhere; live updates as a later requirement; for edits, last write wins silently, or merging field by field.
- **Why:** a Grocy pain point: its server-rendered pages didn't update when the author scanned something in. The event tables already exist (section 12), so the cost is one stream in the host and refetching in the UI. Silently overwriting someone else's newer change is the kind of quiet data loss the strict-and-loud principle rules out; merging guesses.
- **Given up:** every module must publish an event for every visible change (checked in contract tests), every screen needs refetch handling, and two people editing the same thing means one of them redoes their edit.
- **Affects:** J8, G1, PRD principles, ERD rules 6.12–6.13 and section 12.

## 2026-12-19: Events are kept for 30 days
- **Decision:** each module deletes its saved events after 30 days. A receiver that was offline longer, or a module installed later, loads current state through the module's API and then follows new events.
- **Alternatives:** keep events forever; a shorter window (e.g. 7 days); keep them until every known receiver has read them.
- **Why:** proposed with the events design and accepted by the user. 30 days covers a self-hosted server that's off for a holiday or a module that breaks and waits for a fix, while keeping the event tables small. Keeping events until every receiver has read them would let one abandoned receiver keep them forever.
- **Given up:** events older than 30 days can't be replayed, so every module must also support filling a new receiver in from its API, and a receiver offline longer than that misses the detail of what changed in between (it sees only the current state).
- **Affects:** [erd.md](../erd.md) section 12.

## 2026-12-19: Multi-module workflows are repeat-safe steps retried forward, with no workflow engine
- **Decision:** the four actions that span modules (cooking, putting shopping away, purging a household, the day-end snapshot) run in the host as plain code. The subject's ID is created first and every step carries it, so a repeated step changes nothing. A saved run record (`host_workflow_run`) lists the steps done; unfinished runs are retried forward on failure and at every start. No undo steps. The day-end snapshot is keyed by household and date and catches up after downtime. No workflow interface is defined until someone wants to plug in an engine.
- **Alternatives:** Temporal (a workflow engine with its own server and database); a durable-execution library inside the host (e.g. DBOS, Restate); defining a workflow interface now with this approach as its default implementation.
- **Why:** there are only four workflows, and they reuse pieces already in the design (IDs created by the caller, repeat-safe writes, saved events). None can fail for a business reason, because deductions record a shortfall instead of refusing (D11), so failures are only technical and retrying forward is always right: the hard part of such designs, undo steps, isn't needed. Temporal would add a server and a database to every self-hosted install and bring rules about replay-safe code that contributors would have to learn. An interface designed before a second implementation exists is usually shaped wrongly by guesses.
- **Given up:** retry logic is hand-written per workflow, which gets harder if workflows multiply. No built-in tools for seeing stuck runs beyond `last_error`. Plugging in Temporal later means designing the interface then.
- **Affects:** D7, F8, F10, G5, A7 (purge); [erd.md](../erd.md) section 12.

## 2026-12-19: Modules trust a signed short-lived token carrying one typed request context
- **Decision:** every module call carries a `RequestContext` (user, person, household, role, permissions) defined once in `shared/`. In one process the host passes it directly; across processes it travels in a JWT signed by the host (EdDSA only, 5-minute expiry), which modules verify with the host's published public key and then validate with the same Zod schema. User-initiated module-to-module calls pass the user's token on; a module's own jobs get a narrowly scoped token. The ai module gets read-only permissions.
- **Alternatives:** trust headers set by the host on a private network; ask the identity module on every request; full OAuth 2 / OpenID Connect now; mutual TLS between services.
- **Why:** module code gets the identical typed context in both setups, so it's the same code and the same tests. Trusting headers would make household separation, the key security property for a hosting provider, depend on every self-hoster's network setup. Asking identity on every request makes identity a live dependency of every module, which breaks using a module outside Gramstock and makes one outage take down everything. Modules holding only a public key can't create tokens. Permissions in the token enforce "AI only suggests" in the system rather than in code. OAuth can be added later on the same tokens; mutual TLS proves which service is calling but not which user.
- **Given up:** a removed member keeps access for up to 5 minutes. Keys must be managed and rotated. JWT libraries have had algorithm-confusion bugs, so the accepted algorithm is fixed and only a well-tested library is used.
- **Affects:** A2, A6, A8, K; [erd.md](../erd.md) section 12.

## 2026-12-19: Events are saved with the change and fetched by the receiver
- **Decision:** each module saves its events in its own table in the same transaction as the change (an outbox). Receivers fetch them with `GET /events?after=<id>` (optionally holding the connection open) and store their own position; in one process the host reads the same tables. Events are short (what changed, not the new state), use the CloudEvents envelope, are delivered at least once, and every receiver is repeat-safe.
- **Alternatives:** leave delivery to each host; webhooks (the sender pushes); a message broker (NATS, Redis Streams, RabbitMQ). "Event-driven architecture" is the style all of these implement, not an alternative to them. Temporal was also considered; it solves multi-step workflows, not broadcasting changes to unknown listeners (see the workflows entry above).
- **Why:** the saved-events table is needed even in one process, to close the gap where a crash saves a change but loses its event, so using it for delivery too means one mechanism. Webhooks would need the same table plus per-subscriber retry tracking. With fetching, a receiver that was down catches up by itself, a module installed later can read back through past events, order comes from the event IDs, and only the receiver has to reach the sender (easier on home networks). Nothing in Gramstock needs cross-module reactions within a second, and the load is tiny, so a broker would only add a server to every install. Short events keep the event contracts small (fewer fields to keep compatible) and make duplicates and wrong order harmless; receivers fetch current state through the typed API.
- **Given up:** a little delay compared with push, unless the connection is held open. Each module stores its own events, which are deleted after 30 days (see the retention entry above). Receivers make an extra API call when they need the new state. A provider needing a broker at scale must add one behind the host.
- **Affects:** all modules' events; [erd.md](../erd.md) sections 3 and 12.

## 2026-12-19: Contracts as oRPC + Zod TypeScript packages (package manager: superseded by [Bun installs packages](#2026-12-20-bun-installs-packages-with-isolated-installs-set-explicitly))
- **Decision:** each module's contract is a TypeScript package written before the code: oRPC routes (contract-first) with Zod schemas for every input, output, event and export file. Server, clients and validators all take their types from it. OpenAPI and JSON Schema are generated from it for other languages and for oasdiff's breaking-change check. Storage uses Drizzle ORM; boundaries are kept by pnpm workspaces, package `exports` and dependency-cruiser.
- **Alternatives:**
  - **TypeSpec** (the earlier plan): a contract language that compiles to OpenAPI. Its TypeScript server generator was still a preview, and its Zod generators are small projects, so types would come from a generation step that can lag behind.
  - **GraphQL** (with Pothos or schema-first, GraphQL Code Generator or gql.tada, GraphQL Inspector): just as typed, and the server enforces response shapes itself. Its federation fits "one food list, modules add fields" and would let a screen like Today load in one query. Rejected because modules mostly perform actions (cook, deduct, scan out) rather than serve a graph to browse; federation needs a gateway and puts cross-module dependencies into the schema; a shared multi-household instance would need query depth and cost limits and batched database lookups; fields are nullable by default and validation is shallow; and events and exports would still need separate schemas. It **can be added later** as an optional layer on top of the module APIs, built from the same contracts, without changing the modules.
  - **tRPC:** no language-neutral contract, so a backend in another language couldn't replace a module.
  - **ts-rest, Hono with zod-openapi:** similar ideas; oRPC is contract-first with OpenAPI output built in.
- **Why:** with TypeScript everywhere, inferring types from one schema leaves nothing to fall out of step, and the same Zod schemas validate at runtime. The generated OpenAPI file keeps the contract open to other languages.
- **Given up:** the source of truth is TypeScript, so a contributor in another language reads the generated OpenAPI file rather than the original. The project depends on oRPC, a younger library (v1 in December 2025) than OpenAPI generators or GraphQL tooling.
- **Affects:** [erd.md](../erd.md) sections 2, 3, 10 and 11.

## 2026-12-19: TypeScript everywhere
- **Decision:** the host, every module, the storage adapters, the UI, scripts and tests are written in TypeScript, in its strictest settings.
- **Alternatives:** a Rust backend with a TypeScript UI; Python with type hints (rejected: hints are optional, many libraries lack them, and nothing enforces them at runtime).
- **Why:** one language means a contract's types are shared by the server, other modules and the UI without translating between languages. It has the most potential contributors, which matters for people taking modules and changing them.
- **Given up:** Rust's stronger guarantees and smaller, faster servers (relevant on a Raspberry Pi). TypeScript's types are erased at runtime, so validation where data arrives is required, and its escape hatches (`any`, `as`) have to be banned by lint rules.
- **Affects:** [erd.md](../erd.md) section 11.

## 2026-12-19: Strong typing everywhere, contracts written first
- **Decision:** every language and tool in the project is strongly and statically typed, in its strictest mode. Contracts are written first, and all server types, clients, event and export types and runtime validators take their types from them (tools: see the oRPC + Zod entry). Data is validated wherever it enters a program. CI fails on edited generated code, on breaking contract changes without a major version, and on responses that don't match the contract.
- **Alternatives:** code-first (write the backend, generate the contract from it); hand-written clients; dynamically typed languages with optional type hints.
- **Why:** decided by the user, to avoid as many bugs from contract mismatches as possible. Contract-first follows from it: with code-first, the published contract is whatever the backend happens to do, so a change can slip into it unnoticed, and a non-reference backend has nothing fixed to match.
- **Given up:** more tooling and a code generation step, slower changes to a contract (edit, regenerate, then implement), and a smaller choice of languages (only those with strict typing and good generators). Contributors can't add quick untyped scripts.
- **Affects:** [erd.md](../erd.md) sections 3 and 11.

## 2026-12-19: One repository, with modules anyone can take out
- **Decision:** Gramstock is developed in one repository. Each module's folder holds everything it needs (contract, code, storage adapters, UI, tests, licence), may use only `shared/` and other modules' contracts (checked in CI), is tested on its own, and is published as its own packages with its own version. Anyone can install a module, copy its folder, or split it into its own repo without cloning the rest.
- **Alternatives:** one repo per module, gathered in a parent repo with git submodules (the earlier plan); a handful of repos (contracts, server, web, data, deploy).
- **Why:** a change that crosses modules is one commit and one test run instead of a pull request per repo in a fixed order, which matters while the design still moves. The user wants people to take the parts they like and extend or change them, and separately published packages and self-contained folders give that without separate repos.
- **Given up:** a module's history, issues and releases share the repo with the others, and keeping modules separate depends on the CI check rather than on repo walls. A module that gets its own maintainers can still be split out later with its history.
- **Affects:** [erd.md](../erd.md) sections 3 and 10.

## 2026-12-19: Modules share IDs, not foreign keys; referenced rows are archived
- **Decision:** a reference to another module's data is a plain UUIDv7, checked by the owning module's API, never a database foreign key. Foods, recipes and people are archived, never deleted.
- **Alternatives:** one shared database with foreign keys everywhere; hard deletes with cascades.
- **Why:** modules can live in separate databases or be replaced individually, and client-made IDs allow offline use later (J7). Archiving keeps history and other modules' references readable.
- **Given up:** the database can't enforce cross-module integrity, so the modules must (validation on write, events on archive). Archived rows pile up until a purge is designed.
- **Affects:** all modules; see [erd.md](../erd.md) section 6.

## 2026-12-19: Stock and nutrition are separate modules
- **Decision:** nutrient values, ranges, targets and snapshots live in a nutrition module; packages, dates and deductions in a stock module. Neither needs the other. Where the PRD uses stock for nutrition (category ranges B5, automatic portions F3), nutrition asks stock for the in-stock products if stock is installed, and otherwise uses the B5a fallback (every product in the category).
- **Alternatives:** one food module holding both, as most pantry and nutrition apps do.
- **Why:** decided by the user, so each can be taken on its own (a pantry app without nutrition, a nutrition tracker without stock).
- **Given up:** a few rules need an interface and a fallback instead of a simple query, and leftovers' nutrition is computed from the recipe rather than kept on the package (open question in D).
- **Affects:** B3, B5, B5a, D12, F3; see [erd.md](../erd.md) section 5.

## 2026-12-19: Modular, with swappable storage, backend and UI
- **Decision:** Gramstock is split into modules (identity, catalog, stock, recipes, nutrition, planner, shopping, ai) that can be combined into different apps. Storage, backend and UI are separate layers that meet at published contracts: an HTTP API and events per module, a storage port per module with a test suite, and a per-module export format.
- **Alternatives:** one application with a single schema and its own UI (Grocy, Tandoor, Mealie).
- **Why:** decided by the user, so anyone can reuse a piece or replace a layer.
- **Given up:** more design up front, and contracts that must be versioned and kept backward compatible.
- **Affects:** all of the ERD.
