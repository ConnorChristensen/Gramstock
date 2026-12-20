# shared/ (`@gramstock/shared`)

The only code every module may use (ERD section 10). It is meant to hold:

- branded IDs and UUIDv7 generation
- amounts with their unit (g, ml), `LocalDate` and `Timestamp`, and `Range`
- the rule for settings that flow down the food tree (ERD section 7)
- the `RequestContext` schema
- text folding for search

**Status:** empty so far: `src/index.ts` exports nothing.

Rules: it imports no module and no app, and uses no Bun- or Node-only APIs (its `tsconfig.json` has no `types`, so lint fails if one slips in), because both the Bun backend and the Node.js web app use it. Its only dependency is Zod.

| Path | What it is |
|---|---|
| `src/` | The code |
| `tests/` | Its tests, run with `bun test` |
| `package.json`, `tsconfig.json` | Package and compiler settings |
