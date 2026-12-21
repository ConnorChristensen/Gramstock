# Changelog: catalog

Versions follow semantic versioning; a breaking contract change is a new major version (ERD section 3).

## Unreleased
- First slice: foods (products and categories), membership with loops refused, barcodes, inheritance choices, duplicate check by name, in-memory storage adapter.
- Events (ERD section 12), HTTP routes with a generated OpenAPI file (contract version 0.1.0), and a SQLite storage adapter with its migration.
- `descendants`: every food inside a category at any depth, each once (D4). The `Catalog` interface now lives in the contract package.
