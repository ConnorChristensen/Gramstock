# tests/

Tests of stock: its rules (`src/`) and, through the storage suite, the in-memory adapter. Run with `bun test`.

Stock may import only the catalog's contract, so its tests use `fake-catalog.ts`, a small stand-in that keeps the part of the contract stock calls. `support.ts` has the fixture: stock on the in-memory adapter, a clock the test moves by hand, and a request context for the household. Deductions from cooking are not built, so `setRemaining` sets what they will later leave on a package. Tests are named after the requirement and, where the PRD gives one, its example (D8's two milks, D4's chocolate, journeys 7 and 8).
