# modules/

One folder per module (ERD section 10). A module folder is complete on its own: contract, code, adapters, tests, README, licence and changelog. Modules use each other only through `contract/` packages; `bun run boundaries` checks it. So far: `identity/`, `catalog/`, `stock/`, `recipes/`, `nutrition/`, `planner/`, `shopping/`, `ai/`, and `today/`, which has screens only.

## How a module is built
The rules are in [contributing/code.md](../docs/contributing/code.md) and the ERD; this is the shape the existing modules give them, for the next module to follow.

- **Packages.** `contract/` (`@gramstock/<module>-contract`) holds the records, inputs and refusal codes as Zod schemas, the module's interface (`api.ts`), the routes, the events, and the storage port with its test suite (a framework-free list of tests). `src/` (`@gramstock/<module>`) holds `create<Module>({ storage, now? })`. Each adapter and `ui/` is its own package. All are workspaces of the root `package.json`, imported by package name.
- **An operation** takes a `RequestContext`, checks its permission, parses its input with the contract's schema, and does its reads and writes in one `storage.transaction`, saving its event there too.
- **On the wire** fields are snake_case as in the ERD, and amounts are plain numbers in g or ml. Inside, amounts become `Grams` or `Millilitres` by the food's measure.
- **A refusal** is a `<Module>Failure` whose `error` is a code with typed parameters.
- **Repeat-safe writes:** the caller chooses the ID. The same request again returns the same result; a different one with that ID is refused. An edit carries `expected_updated_at`, and every write makes `updated_at` strictly later.
- **Using another module** goes through a port in the user's own contract that picks the calls it makes (`CatalogForStock` in `stock/contract/src/catalog-port.ts`). Its tests wire a small fake; the host wires the real module, and the host's tests run them together.
- **Tests** have a `support.ts` with a fixture: a clock moved by hand, a request context, and `refusal()` to read a refusal's code. `expect` is strictly typed, so branded values are compared with `expect<string>(…)`.
- **Screens** live in `ui/` and take a `locale` prop; their words come from the module's messages, and the end-to-end tests read their labels from the same messages.
