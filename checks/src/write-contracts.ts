// `bun run contracts`: rewrites the generated contract files from the contracts.
import { join } from "node:path";
import { generateContractFiles } from "./contracts.ts";

const root = join(import.meta.dir, "..", "..");
for (const file of await generateContractFiles()) {
  await Bun.write(join(root, file.path), file.content);
  console.log(`wrote ${file.path}`);
}
