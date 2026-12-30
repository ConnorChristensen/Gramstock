// Builds the files generated from each module's contract (ERD section 11): the OpenAPI 3.1 file of its
// HTTP API and the JSON Schema of its events. Both are committed and never edited by hand; `bun run
// contracts` rewrites them, and a test (checks/tests/contracts.test.ts) fails when a committed file differs
// from what the contract now generates.
import { OpenAPIGenerator } from "@orpc/openapi";
import { ZodToJsonSchemaConverter } from "@orpc/zod/zod4";
import { z } from "zod";
import { AiError } from "@gramstock/ai-contract/errors";
import { AiEvent } from "@gramstock/ai-contract/events";
import { AI_CONTRACT_VERSION, aiContract } from "@gramstock/ai-contract/routes";
import { CatalogError } from "@gramstock/catalog-contract/errors";
import { CatalogEvent } from "@gramstock/catalog-contract/events";
import { CATALOG_CONTRACT_VERSION, catalogContract } from "@gramstock/catalog-contract/routes";
import { BarcodeMatchWire, FoodViewWire } from "@gramstock/catalog-contract/wire";
import { IdentityError } from "@gramstock/identity-contract/errors";
import { IdentityEvent } from "@gramstock/identity-contract/events";
import { HouseholdRecord, PersonRecord } from "@gramstock/identity-contract/records";
import { IDENTITY_CONTRACT_VERSION, identityContract } from "@gramstock/identity-contract/routes";
import { NutritionError } from "@gramstock/nutrition-contract/errors";
import { NutritionEvent } from "@gramstock/nutrition-contract/events";
import { NUTRITION_CONTRACT_VERSION, nutritionContract } from "@gramstock/nutrition-contract/routes";
import { FoodDefaultsWire, FoodValuesWire } from "@gramstock/nutrition-contract/wire";
import { PlannerError } from "@gramstock/planner-contract/errors";
import { PlannerEvent } from "@gramstock/planner-contract/events";
import { PLANNER_CONTRACT_VERSION, plannerContract } from "@gramstock/planner-contract/routes";
import { WeekViewWire } from "@gramstock/planner-contract/wire";
import { RecipesError } from "@gramstock/recipes-contract/errors";
import { RecipesEvent } from "@gramstock/recipes-contract/events";
import { RECIPES_CONTRACT_VERSION, recipesContract } from "@gramstock/recipes-contract/routes";
import { RecipeViewWire } from "@gramstock/recipes-contract/wire";
import { ShoppingError } from "@gramstock/shopping-contract/errors";
import { ShoppingEvent } from "@gramstock/shopping-contract/events";
import { SHOPPING_CONTRACT_VERSION, shoppingContract } from "@gramstock/shopping-contract/routes";
import { EntryWire } from "@gramstock/shopping-contract/wire";
import { StockError } from "@gramstock/stock-contract/errors";
import { StockEvent } from "@gramstock/stock-contract/events";
import { STOCK_CONTRACT_VERSION, stockContract } from "@gramstock/stock-contract/routes";
import { AvailableWire, ExpiryListWire, KeepStockedWire, MovementWire, PackageWire } from "@gramstock/stock-contract/wire";

/** One generated file: its path relative to the repository root, and what it should hold. */
export interface GeneratedFile {
  readonly path: string;
  readonly content: string;
}

const generator = new OpenAPIGenerator({ schemaConverters: [new ZodToJsonSchemaConverter()] });

function json(value: unknown): string {
  return `${JSON.stringify(value, null, 2)}\n`;
}

export async function generateContractFiles(): Promise<GeneratedFile[]> {
  // Schemas used again and again are written once, under components, and referred to.
  const identity = await generator.generate(identityContract, {
    info: { title: "Gramstock identity", version: IDENTITY_CONTRACT_VERSION },
    servers: [{ url: "/identity" }],
    commonSchemas: {
      IdentityError: { schema: IdentityError, strategy: "output" },
      Household: { schema: HouseholdRecord, strategy: "output" },
      Person: { schema: PersonRecord, strategy: "output" },
    },
  });
  const catalog = await generator.generate(catalogContract, {
    info: { title: "Gramstock catalog", version: CATALOG_CONTRACT_VERSION },
    servers: [{ url: "/catalog" }],
    commonSchemas: {
      CatalogError: { schema: CatalogError, strategy: "output" },
      FoodView: { schema: FoodViewWire, strategy: "output" },
      BarcodeMatch: { schema: BarcodeMatchWire, strategy: "output" },
    },
  });
  const stock = await generator.generate(stockContract, {
    info: { title: "Gramstock stock", version: STOCK_CONTRACT_VERSION },
    servers: [{ url: "/stock" }],
    commonSchemas: {
      StockError: { schema: StockError, strategy: "output" },
      Package: { schema: PackageWire, strategy: "output" },
      Movement: { schema: MovementWire, strategy: "output" },
      Available: { schema: AvailableWire, strategy: "output" },
      ExpiryList: { schema: ExpiryListWire, strategy: "output" },
      KeepStocked: { schema: KeepStockedWire, strategy: "output" },
    },
  });
  const recipes = await generator.generate(recipesContract, {
    info: { title: "Gramstock recipes", version: RECIPES_CONTRACT_VERSION },
    servers: [{ url: "/recipes" }],
    commonSchemas: {
      RecipesError: { schema: RecipesError, strategy: "output" },
      RecipeView: { schema: RecipeViewWire, strategy: "output" },
    },
  });
  const nutrition = await generator.generate(nutritionContract, {
    info: { title: "Gramstock nutrition", version: NUTRITION_CONTRACT_VERSION },
    servers: [{ url: "/nutrition" }],
    commonSchemas: {
      NutritionError: { schema: NutritionError, strategy: "output" },
      FoodValues: { schema: FoodValuesWire, strategy: "output" },
      FoodDefaults: { schema: FoodDefaultsWire, strategy: "output" },
    },
  });
  const planner = await generator.generate(plannerContract, {
    info: { title: "Gramstock planner", version: PLANNER_CONTRACT_VERSION },
    servers: [{ url: "/planner" }],
    commonSchemas: {
      PlannerError: { schema: PlannerError, strategy: "output" },
      Week: { schema: WeekViewWire, strategy: "output" },
    },
  });
  const shopping = await generator.generate(shoppingContract, {
    info: { title: "Gramstock shopping", version: SHOPPING_CONTRACT_VERSION },
    servers: [{ url: "/shopping" }],
    commonSchemas: {
      ShoppingError: { schema: ShoppingError, strategy: "output" },
      Entry: { schema: EntryWire, strategy: "output" },
    },
  });
  const ai = await generator.generate(aiContract, {
    info: { title: "Gramstock ai", version: AI_CONTRACT_VERSION },
    servers: [{ url: "/ai" }],
    commonSchemas: {
      AiError: { schema: AiError, strategy: "output" },
    },
  });
  return [
    { path: "modules/identity/contract/openapi.json", content: json(identity) },
    { path: "modules/identity/contract/events.schema.json", content: json(z.toJSONSchema(IdentityEvent, { io: "output" })) },
    { path: "modules/catalog/contract/openapi.json", content: json(catalog) },
    { path: "modules/catalog/contract/events.schema.json", content: json(z.toJSONSchema(CatalogEvent, { io: "output" })) },
    { path: "modules/stock/contract/openapi.json", content: json(stock) },
    { path: "modules/stock/contract/events.schema.json", content: json(z.toJSONSchema(StockEvent, { io: "output" })) },
    { path: "modules/recipes/contract/openapi.json", content: json(recipes) },
    { path: "modules/recipes/contract/events.schema.json", content: json(z.toJSONSchema(RecipesEvent, { io: "output" })) },
    { path: "modules/nutrition/contract/openapi.json", content: json(nutrition) },
    { path: "modules/nutrition/contract/events.schema.json", content: json(z.toJSONSchema(NutritionEvent, { io: "output" })) },
    { path: "modules/planner/contract/openapi.json", content: json(planner) },
    { path: "modules/planner/contract/events.schema.json", content: json(z.toJSONSchema(PlannerEvent, { io: "output" })) },
    { path: "modules/shopping/contract/openapi.json", content: json(shopping) },
    { path: "modules/shopping/contract/events.schema.json", content: json(z.toJSONSchema(ShoppingEvent, { io: "output" })) },
    { path: "modules/ai/contract/openapi.json", content: json(ai) },
    { path: "modules/ai/contract/events.schema.json", content: json(z.toJSONSchema(AiEvent, { io: "output" })) },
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
