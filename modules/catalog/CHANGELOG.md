# Changelog: catalog

Versions follow semantic versioning; a breaking contract change is a new major version (ERD section 3).

## Unreleased
- First slice: foods (products and categories), membership with loops refused, barcodes, inheritance choices, duplicate check by name, in-memory storage adapter. Not yet served over HTTP.
- `descendants`: every food inside a category at any depth, each once (D4). The `Catalog` interface now lives in the contract package.
