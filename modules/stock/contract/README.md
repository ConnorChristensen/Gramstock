# contract/

What other code may depend on (`@gramstock/stock-contract`). It uses `shared/` and the catalog's contract, nothing else in the repo, and no Bun- or Node-only APIs.

`src/records.ts` has the tables, `inputs.ts` what callers send and receive, `errors.ts` the refusal codes, `api.ts` the operations as other modules see them, `catalog-port.ts` the part of the catalog stock calls, `storage.ts` the storage port and `storage-suite.ts` the test suite every adapter must pass. Routes and generated OpenAPI come with the HTTP server (milestone 3).
