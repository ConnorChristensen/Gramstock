// Builds the files generated from each module's contract (ERD section 11): the OpenAPI 3.1 file of its
// HTTP API and the JSON Schema of its events. Both are committed and never edited by hand; `bun run
// contracts` rewrites them, and a test (checks/tests/contracts.test.ts) fails when a committed file differs
// from what the contract now generates.
import { OpenAPIGenerator } from "@orpc/openapi";
import { ZodToJsonSchemaConverter } from "@orpc/zod/zod4";
import { z } from "zod";
import { CatalogError } from "@gramstock/catalog-contract/errors";
import { CatalogEvent } from "@gramstock/catalog-contract/events";
import { CATALOG_CONTRACT_VERSION, catalogContract } from "@gramstock/catalog-contract/routes";
import { BarcodeMatchWire, FoodViewWire } from "@gramstock/catalog-contract/wire";

/** One module's generated files, by path relative to the repository root. */
export interface GeneratedFile {
  readonly path: string;
  readonly content: string;
}

const generator = new OpenAPIGenerator({ schemaConverters: [new ZodToJsonSchemaConverter()] });

function json(value: unknown): string {
  return `${JSON.stringify(value, null, 2)}\n`;
}

export async function generateContractFiles(): Promise<GeneratedFile[]> {
  const catalog = await generator.generate(catalogContract, {
    info: { title: "Gramstock catalog", version: CATALOG_CONTRACT_VERSION },
    servers: [{ url: "/catalog" }],
    // Schemas used again and again are written once, under components, and referred to.
    commonSchemas: {
      CatalogError: { schema: CatalogError, strategy: "output" },
      FoodView: { schema: FoodViewWire, strategy: "output" },
      BarcodeMatch: { schema: BarcodeMatchWire, strategy: "output" },
    },
  });
  return [
    { path: "modules/catalog/contract/openapi.json", content: json(catalog) },
    { path: "modules/catalog/contract/events.schema.json", content: json(z.toJSONSchema(CatalogEvent, { io: "output" })) },
  ];
}

/** The paths of the generated files whose committed text (`null` if missing) differs from what the contract generates. */
export async function staleFiles(
  generated: readonly GeneratedFile[],
  readCommitted: (path: string) => Promise<string | null>,
): Promise<string[]> {
  const stale: string[] = [];
  for (const file of generated) {
    if ((await readCommitted(file.path)) !== file.content) {
      stale.push(file.path);
    }
  }
  return stale;
}
