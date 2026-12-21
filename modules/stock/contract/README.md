# contract/

What other code may depend on (`@gramstock/stock-contract`). It uses `shared/` and the catalog's contract, nothing else in the repo, and no Bun- or Node-only APIs.

`src/records.ts` has the tables, `inputs.ts` what callers send and receive, `errors.ts` the refusal codes, `api.ts` the operations as other modules see them, `catalog-port.ts` the part of the catalog stock calls, `storage.ts` the storage port and `storage-suite.ts` the test suite every adapter must pass. `routes.ts` is the oRPC contract of the HTTP API, with its five named refusals and `refusalNameOf`; `wire.ts` the JSON shapes of records with amounts (g and ml as decimals); `events.ts` the event types. `openapi.json` and `events.schema.json` are generated from them by `bun run contracts` and checked in.
