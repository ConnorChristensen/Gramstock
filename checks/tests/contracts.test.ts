// The files generated from the contracts (OpenAPI, event JSON Schema) are committed and never edited by
// hand (ERD section 11). This fails when one differs from what its contract now generates; run
// `bun run contracts` to rewrite them, and commit the result with the contract change.
import { expect, test } from "bun:test";
import { join } from "node:path";
import { generateContractFiles, staleFiles } from "../src/contracts.ts";

const root = join(import.meta.dir, "..", "..");

async function committed(path: string): Promise<string | null> {
  const file = Bun.file(join(root, path));
  return (await file.exists()) ? file.text() : null;
}

test("every generated contract file is up to date", async () => {
  expect(await staleFiles(await generateContractFiles(), committed)).toEqual([]);
});

test("the check names a file that was edited by hand, and one that is missing", async () => {
  const generated = await generateContractFiles();
  const first = generated[0];
  expect(first).toBeDefined();
  if (first === undefined) {
    return;
  }
  const edited = async (path: string) => (path === first.path ? `${first.content} ` : committed(path));
  expect(await staleFiles(generated, edited)).toEqual([first.path]);
  const missing = async (path: string) => (path === first.path ? null : committed(path));
  expect(await staleFiles(generated, missing)).toEqual([first.path]);
});
