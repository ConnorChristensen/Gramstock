# checks/tests/fixtures/

Sample code that exists only to be checked by the tests next to it. Nothing here runs in the app.

`boundaries/` is a fake repository (`modules/a`, `modules/b`, `shared/`, `host/`) with one allowed import (`modules/b/src/ok.ts`) and four forbidden ones, each named for what it does wrong. Every file starts with a comment saying which rule it breaks. `../boundaries.test.ts` runs dependency-cruiser inside it and requires exactly those four violations.
