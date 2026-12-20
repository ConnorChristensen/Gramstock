# checks/

Tests of the repository's own checks, not of the app. A check that can't fail proves nothing, so each one that guards a rule has a test that shows it failing on purpose.

| Path | What it is |
|---|---|
| `tests/` | The tests (see its README) |
| `tsconfig.json` | TypeScript settings for these tests |
| `package.json` | Makes this a workspace package so it can declare its own dependencies (the isolated linker refuses undeclared ones) |

Run everything with `bun run check` from the repository root.
