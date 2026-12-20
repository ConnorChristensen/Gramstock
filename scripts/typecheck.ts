// Type-checks every TypeScript project in the repo with TypeScript 7 (ERD section 11).
const projects: readonly string[] = ["shared/tsconfig.json", "shared/tests/tsconfig.json", "scripts/tsconfig.json"];

let failed = false;
for (const project of projects) {
  const run = Bun.spawnSync(["bunx", "--no-install", "tsc", "--noEmit", "-p", project], {
    stdout: "inherit",
    stderr: "inherit",
  });
  if (run.exitCode !== 0) {
    failed = true;
  }
}
process.exit(failed ? 1 : 0);
