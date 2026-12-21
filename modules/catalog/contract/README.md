# contract/

What other code may depend on (`@gramstock/catalog-contract`). It uses `shared/` and nothing else in the repo, and no Bun- or Node-only APIs.

`src/records.ts` has the tables, `inputs.ts` what callers send and receive, `api.ts` the operations as other modules see them, `errors.ts` the refusal codes, `storage.ts` the storage port and `storage-suite.ts` the test suite every adapter must pass. Routes and generated OpenAPI come with the HTTP server (milestone 3).
