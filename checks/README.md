# checks/

Tests of the repository's own checks rather than of the app. A check that can't fail proves nothing, so each check that guards a rule has a test that shows it failing on purpose. Run everything with `bun run check` from the repository root.

`src/contracts.ts` generates each module's `openapi.json` and `events.schema.json` from its contract; `tests/contracts.test.ts` fails when a checked-in file differs from what the contract now produces, and shows that it would. `bun run contracts` rewrites them.
