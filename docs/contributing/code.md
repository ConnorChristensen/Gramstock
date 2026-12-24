# Contributing code

Part of the [contributing rules](README.md). These rules apply to all code, from the first line. They summarise the [ERD](../erd.md), which is the authority: where this file and the ERD disagree, the ERD wins, and this file gets fixed.

## Before you write code
- **The requirement exists.** Name the requirement IDs the change implements. If there's no requirement, change the docs first ([docs.md](docs.md)).
- **The contract comes first.** A change to a module's API, events or export format starts in its `contract/` package (ERD section 11).
- **Check tools and APIs against the version you pinned,** not from memory. Read the docs or source of that exact version.

## Modules and boundaries (ERD sections 4, 6, 10)
- **One module owns each table** and is the only one that writes it. Table names start with the module name.
- **Modules use each other only through contracts.** A module may import `shared/` and other modules' `contract/` packages, nothing else. No foreign keys across modules; references are plain IDs, validated by the owning module's API.
- **Optional dependencies need a fallback,** so a module works with only its required dependencies installed.
- **A module folder is complete on its own:** contract, code, adapters, UI, tests, README, licence, changelog.
- **Follow the rules every module follows** (ERD section 6): UUIDv7 IDs, archive instead of delete for anything referenced, amounts in the food's base unit, repeat-safe writes, computed values not stored, an event for every visible change, edits checked with `updated_at`.

## Types (ERD section 11)
- **TypeScript in strict mode everywhere,** with the compiler and lint settings in the ERD. Warnings are errors.
- **No `as` and no `any`.** A type assertion (`as T`, `<T>x`, `as unknown as T`) tells the compiler something it hasn't checked, and `any` turns checking off: both hide a typing problem instead of fixing it. Give the value its real type: validate it with a Zod schema, narrow it with a type guard, or change the function's signature. `as const` is allowed, because it can't override a type. A real exception needs a good reason, argued case by case: a lint-disable comment for that rule on that line, with the reason after ` -- ` (at least 20 characters), which a test checks. "It was quicker" and "the compiler is wrong" aren't reasons until shown.
- **Types come from Zod schemas in the contract,** never written twice by hand.
- **Use the domain types:** a distinct ID type per table, amounts with their unit, `date` vs `timestamp`, ranges as `{min, avg, max}`, unknown nutrients as `Unknown`, never 0.
- **Validate every input where it arrives:** requests, events, imports, external sources, configuration.
- **Generated files (OpenAPI, JSON Schema, migrations) are never edited by hand.** Regenerate them.
- **A breaking contract change** needs a new major version of that module.

## Imports and exports
- **No barrel files.** A barrel is a file that only re-exports other files (`index.ts` with `export * from "./x.ts"`). Import from the file that defines the thing (`@gramstock/shared/amounts/gram`, `../src/range.ts`), and give a package `exports` that point at its files, not at one index. Lint fails on `export *` barrels; a file of named re-exports (`export { x } from`) isn't detected, so a reviewer looks for those.
- **Why it's fine to type the longer path:** editors and AI agents write imports, so a barrel saves almost nothing, while it hides where code lives, makes every importer load every file behind it, and makes cycles easier to create.
- **A file groups what changes together.** Put code in a folder per concept (`amounts/`), with what its files share in `shared.ts`, rather than one big file or an index over many.

## Languages and regions (ERD section 13)
- **No user-facing text in code.** Every string is in a message file and compiled to a typed function. APIs, events and errors carry codes and typed parameters, never sentences.
- **Format with `Intl`,** using the locale from the request context. No hand-written number or date formats.
- **Logical layout directions** (start/end), so right-to-left works.
- Metric only: g and ml.

## Behaviour
- **Strict and loud.** Refuse ambiguous or inconsistent input with a code that says why. Never guess, silently clamp or fall back without telling the user.
- **Errors are data.** Every error is saved for 30 days (ERD rule 6.13), so give it a specific code and the IDs it is about, and never put a secret in its parameters or message.
- **Deterministic core.** No feature depends on AI. AI only suggests, and its permissions are read-only.
- **Don't invent data.** Seed and reference data (the shelf-life table, the guideline, nutrients) is built by scripts from a named, licensed source, never typed in by hand or generated.

## Tests
- **Every change has tests** that would fail without it.
- Storage adapters pass their module's storage test suite on a real database; servers pass contract tests that validate every response.
- **Generated contract files are checked in** (`contract/openapi.json`, `events.schema.json`). After changing a module's routes or events, run `bun run contracts`; `bun run check` fails while they are out of date.
- Every write publishes its event (ERD rule 6.11), and each module's `events.test.ts` checks it.
- UI changes pass the end-to-end tests, including the pseudo-locale and right-to-left runs.
- **Run the checks before you commit:** type-check, lint, tests, and the boundary check. Don't commit with a failing check, and don't disable a check to get past it.

## Dependencies
- **Pin every dependency and tool to an exact version.** No ranges, no `latest`. A pre-release (beta, release candidate) is allowed when the project's owner has chosen it and the decision says why ([decisions/architecture.md](../decisions/architecture.md)).
- **Add a dependency only when it earns its place.** Prefer the platform and the libraries already in use. A new runtime dependency is a decision: record it in [decisions](../decisions/README.md).
- **Licences must be compatible with MIT.** Check before adding.
- **Copied or ported code keeps its notice.** Code taken from another project, or logic ported from another language, must come from an MIT-compatible project; its copyright and licence notice go in the receiving module's `LICENSE` (and Apache-2.0 `NOTICE` text with it), and the source is named in a comment where the code starts. Never copy from AGPL, GPL, non-commercial or Commons Clause projects. See [reuse.md](../reuse.md).
- Container images, when they exist, are pinned to an exact tag, never `latest`.

## Secrets and data
- **Secrets never go in the repo.** Configuration comes from the environment; commit an example file with placeholder values.
- **No real household data in the repo,** not even the author's: no exports, databases or screenshots with personal data. Test data is made up and obviously so.
