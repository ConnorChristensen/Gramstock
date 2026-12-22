// Module-boundary rules, run by `bun run boundaries` (dependency-cruiser; ERD section 10, rule 2).
// A module may import `shared/` and other modules' `contract/` packages, nothing else in the repo; its `ui/` package may also import the shared `ui/`.
// Tested by checks/tests/boundaries.test.ts.
/** @type {import('dependency-cruiser').IConfiguration} */
module.exports = {
  forbidden: [
    {
      name: "module-uses-only-foreign-contracts",
      comment: "A module may use another module's contract/ package, never its src, adapters, ui or tests.",
      severity: "error",
      from: { path: "^modules/([^/]+)/" },
      to: { path: "^modules/[^/]+/(?!contract/)", pathNot: "^modules/$1/" },
    },
    {
      name: "module-does-not-use-apps",
      comment: "Modules never import the host, the web app, sources, data or checks.",
      severity: "error",
      from: { path: "^modules/" },
      to: { path: "^(host|web|sources|data|deploy|checks)/" },
    },
    {
      name: "only-module-screens-use-ui",
      comment: "The shared ui/ package (shadcn components) is for screens: a module's contract, logic, adapters and tests never import it.",
      severity: "error",
      from: { path: "^modules/[^/]+/(?!ui/)" },
      to: { path: "^ui/" },
    },
    {
      name: "ui-is-a-leaf",
      comment: "ui/ depends on no module and no app.",
      severity: "error",
      from: { path: "^ui/" },
      to: { path: "^(modules|host|web|sources|data|deploy|checks)/" },
    },
    {
      name: "contract-is-standalone",
      comment: "A contract package never imports its own module's implementation.",
      severity: "error",
      from: { path: "^modules/([^/]+)/contract/" },
      to: { path: "^modules/$1/(src|adapters|ui|tests)/" },
    },
    {
      name: "shared-is-a-leaf",
      comment: "shared/ depends on no module and no app.",
      severity: "error",
      from: { path: "^shared/" },
      to: { path: "^(modules|host|web|sources|data|deploy|checks)/" },
    },
    {
      name: "source-uses-only-shared",
      comment: "A source adapter suggests data and the host carries it on: it imports shared/ (the lookup types) and nothing else in the repo.",
      severity: "error",
      from: { path: "^sources/([^/]+)/" },
      to: { path: "^(modules|host|web|ui|data|deploy|checks)/" },
    },
    { name: "no-circular", severity: "error", from: {}, to: { circular: true } },
    { name: "not-to-unresolvable", severity: "error", from: {}, to: { couldNotResolve: true } },
  ],
  options: {
    doNotFollow: { path: "node_modules" },
    exclude: { path: "(^|/)node_modules/" },
    tsPreCompilationDeps: true,
    enhancedResolveOptions: { exportsFields: ["exports"], conditionNames: ["import", "default"], extensions: [".ts", ".js"] },
  },
};
