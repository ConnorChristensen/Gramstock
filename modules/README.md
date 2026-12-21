# modules/

One folder per module (ERD section 10). A module folder is complete on its own: contract, code, adapters, tests, README, licence and changelog. Modules use each other only through `contract/` packages; `bun run boundaries` checks it. So far: `catalog/`, `stock/`.
