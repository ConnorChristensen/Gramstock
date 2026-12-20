# checks/tests/

| File | What it proves |
|---|---|
| `boundaries.test.ts` | The module-boundary rules in `.dependency-cruiser.cjs` report exactly the forbidden imports in `fixtures/` and nothing else |
| `isolated-linker.test.ts` | A package can import only the dependencies it declares (`bunfig.toml` sets the isolated linker); this fails under a hoisted install |
| `fixtures/` | Small fake repository layouts the boundary test runs against (see its README) |
