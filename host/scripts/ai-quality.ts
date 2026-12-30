// K7: how well a model reads and converts whole recipes, how long it takes and what it costs. It runs the host as it
// is (the categories, the check of the answer) on a throwaway database, one request per recipe.
//
//   bun run ai:test-models                 says what it would do; spends nothing
//   bun run ai:test-models -- --dry-run    the whole flow, answered from the expected lines; spends nothing
//   bun run ai:test-models -- --yes        asks the real models, which costs money
//   --models a,b     which models (default: claude-sonnet-5-6,claude-opus-5-6)
//   --cases file     another case file, instead of the made-up ones in ai-cases/; may be given more than once
//
// A case file is `{ categories, recipes }`. A category is `{ name, measure? }`. A recipe is `{ name, text }` or
// `{ name, url }`, with `ingredients` and `mentions`. An ingredient is `{ line, expect?, amount? }`: the line as the
// recipe has it, the category's name (a list of names that would do, or null for one to be proposed) and the g or ml.
// `mentions` are words the converted steps must hold. A recipe without `ingredients` is only printed, to see what is
// read from a page. A household's own recipes belong in a file outside the repository.
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { z } from "zod";
import { createAnthropicProvider } from "@gramstock/ai-anthropic/anthropic-provider";
import { AiFailure } from "@gramstock/ai-contract/errors";
import type { RecipeImport } from "@gramstock/ai-contract/inputs";
import type { AiProvider, RecipeRequest } from "@gramstock/ai-contract/provider";
import { FoodId, newId } from "@gramstock/shared/ids";
import { loadConfig } from "../src/config.ts";
import { createHost } from "../src/main.ts";

/** Dollars per million tokens, in and out, as Anthropic's pricing page had them on 2026-12-30. */
const PRICES: Readonly<Record<string, readonly [number, number]>> = {
  "claude-sonnet-5-6": [2, 10],
  "claude-opus-5-6": [4, 20],
};

/** An amount this close to the expected one is right; one out by this factor fails the model. */
const CLOSE = 0.15;
const FAR = 2;
/** The share of categories, and of amounts, that must be right. */
const ENOUGH = 0.9;

const Line = z.object({ line: z.string(), expect: z.union([z.string(), z.array(z.string())]).nullable().optional(), amount: z.number().positive().optional() });
const Recipe = z
  .object({ name: z.string(), text: z.string().optional(), url: z.string().optional(), ingredients: z.array(Line).default([]), mentions: z.array(z.string()).default([]) })
  .refine((recipe) => (recipe.text === undefined) !== (recipe.url === undefined), "a recipe has a text or a url");
type Recipe = z.infer<typeof Recipe>;
const Cases = z.object({
  categories: z.array(z.object({ name: z.string(), measure: z.enum(["g", "ml"]).default("g") })),
  recipes: z.array(Recipe).min(1).max(20),
});
type Cases = z.infer<typeof Cases>;

const { values } = parseArgs({
  args: Bun.argv.slice(2),
  options: {
    yes: { type: "boolean", default: false },
    "dry-run": { type: "boolean", default: false },
    models: { type: "string", default: Object.keys(PRICES).join(",") },
    cases: { type: "string", multiple: true },
  },
});
const models = values["dry-run"] ? ["dry-run"] : values.models.split(",");
const files = values.cases ?? ["en", "nl"].map((name) => join(import.meta.dir, "ai-cases", `${name}.json`));

const namesOf = (expect: string | readonly string[]) => [expect].flat().map((name) => name.toLowerCase());
const same = (line: string) => line.toLowerCase().replace(/\s+/gu, " ").trim();

/** Answers with what the case expects, so the flow and the scoring run without a request. */
function expected(request: RecipeRequest, recipe: Recipe): unknown {
  return {
    name: recipe.name,
    type: "main",
    no_cooking: false,
    finished_weight_g: null,
    steps: [{ text: ["Test step.", ...recipe.mentions].join(" "), original: "" }],
    ingredients: recipe.ingredients.map((line) => {
      const at = line.expect === null || line.expect === undefined ? -1 : request.categories.findIndex((category) => namesOf(line.expect ?? []).includes(category.name.toLowerCase()));
      return { step: 1, original: line.line, original_amount: null, original_unit: null, amount: line.amount ?? 1, category: at < 0 ? null : at + 1, new_category: at < 0 ? { name: `test ${line.line}`.slice(0, 100), unit: "g" } : null, note: null, optional: false };
    }),
  };
}

interface Score {
  lines: number;
  missing: number;
  invented: number;
  categories: number;
  rightCategories: number;
  amounts: number;
  rightAmounts: number;
  far: number;
  unsaid: number;
  failed: number;
}

/** Holds what was read against what was expected, printing every line that isn't right. */
function scored(score: Score, recipe: Recipe, read: RecipeImport, categoryName: ReadonlyMap<FoodId, string>): void {
  const nameOf = (food: RecipeImport["ingredients"][number]["food"]) => (food.kind === "new" ? `new: ${food.name}` : (categoryName.get(food.food_id) ?? "?"));
  if (recipe.ingredients.length === 0) {
    for (const row of read.ingredients) {
      console.log(`  read  ${row.original}  →  ${nameOf(row.food)}, ${String(row.amount)}`);
    }
    return;
  }
  const left = new Set(read.ingredients);
  for (const wanted of recipe.ingredients) {
    score.lines += 1;
    // A line that goes into two steps is read as two, which together are its amount.
    const rows = [...left].filter((row) => same(row.original) === same(wanted.line));
    const [first] = rows;
    if (first === undefined) {
      score.missing += 1;
      console.log(`  MISSING  ${wanted.line}`);
      continue;
    }
    for (const row of rows) {
      left.delete(row);
    }
    const wrong: string[] = [];
    if (wanted.expect !== undefined) {
      score.categories += 1;
      const right = wanted.expect === null ? first.food.kind === "new" : first.food.kind === "existing" && namesOf(wanted.expect).includes(nameOf(first.food).toLowerCase());
      score.rightCategories += right ? 1 : 0;
      if (!right) {
        wrong.push(`category ${nameOf(first.food)}, expected ${wanted.expect === null ? "a new one" : [wanted.expect].flat().join(" or ")}`);
      }
    }
    if (wanted.amount !== undefined) {
      score.amounts += 1;
      const got = rows.reduce((sum, row) => sum + (row.amount ?? 0), 0);
      const right = Math.abs(got - wanted.amount) <= wanted.amount * CLOSE;
      score.rightAmounts += right ? 1 : 0;
      score.far += got >= wanted.amount * FAR || got <= wanted.amount / FAR ? 1 : 0;
      if (!right) {
        wrong.push(`amount ${String(got)}, expected ${String(wanted.amount)}`);
      }
    }
    if (wrong.length > 0) {
      console.log(`  wrong    ${wanted.line}: ${wrong.join("; ")}`);
    }
  }
  for (const row of left) {
    score.invented += 1;
    console.log(`  INVENTED ${row.original}  →  ${nameOf(row.food)}`);
  }
  const steps = read.steps.map((step) => step.text).join(" ").toLowerCase();
  for (const word of recipe.mentions.filter((mention) => !steps.includes(mention.toLowerCase()))) {
    score.unsaid += 1;
    console.log(`  wrong    the steps don't say "${word}"`);
  }
}

async function run(model: string): Promise<void> {
  const score: Score = { lines: 0, missing: 0, invented: 0, categories: 0, rightCategories: 0, amounts: 0, rightAmounts: 0, far: 0, unsaid: 0, failed: 0 };
  const usage = { input_tokens: 0, output_tokens: 0 };
  let seconds = 0;
  for (const file of files) {
    const cases = Cases.parse(JSON.parse(readFileSync(file, "utf8")));
    for (const recipe of cases.recipes) {
      const provider: AiProvider = values["dry-run"]
        ? { name: "dry run", model, readRecipe: (request) => Promise.resolve({ recipe: expected(request, recipe), usage: { input_tokens: 0, output_tokens: 0 } }) }
        : createAnthropicProvider({ apiKey: apiKey(), model });
      const folder = mkdtempSync(join(tmpdir(), "gramstock-ai-"));
      try {
        const config = loadConfig({ GRAMSTOCK_DEV_MODE: "1", DATABASE_URL: `file:${join(folder, "test.sqlite")}` });
        const host = await createHost(config, undefined, undefined, undefined, undefined, {
          ...provider,
          readRecipe: async (request, signal) => {
            const answer = await provider.readRecipe(request, signal);
            usage.input_tokens += answer.usage.input_tokens;
            usage.output_tokens += answer.usage.output_tokens;
            return answer;
          },
        });
        const context = await host.contextOf();
        const categoryName = new Map<FoodId, string>();
        for (const category of cases.categories) {
          const id = newId(FoodId);
          await host.catalog.createFood(context, { kind: "category", id, name: category.name, measure: category.measure, parents: [] });
          categoryName.set(id, category.name);
        }
        const settings = await host.ai.getSettings(context);
        await host.ai.updateSettings(context, { enabled: true, expected_updated_at: settings.updated_at });
        console.log(`\n${model}: ${recipe.name}`);
        const started = performance.now();
        try {
          const read = await host.ai.importRecipe(context, recipe.url === undefined ? { text: recipe.text ?? "" } : { url: recipe.url });
          // A line may be read as a category the household didn't list, such as Fruit, or as one of its products.
          scored(score, recipe, read, categoryName);
        } catch (error) {
          if (!(error instanceof AiFailure)) {
            throw error;
          }
          score.failed += 1;
          console.log(`  FAILED   ${error.error.code}`);
        }
        seconds += (performance.now() - started) / 1000;
        host.db.$client.close();
      } finally {
        rmSync(folder, { recursive: true, force: true });
      }
    }
  }
  const passed = score.failed === 0 && score.missing === 0 && score.invented === 0 && score.far === 0 && score.unsaid === 0 && score.rightCategories >= ENOUGH * score.categories && score.rightAmounts >= ENOUGH * score.amounts;
  const price = PRICES[model];
  console.log(`\n${model} ${passed ? "PASS" : "FAIL"}: ${String(score.failed)} recipes failed; of ${String(score.lines)} lines ${String(score.missing)} missing and ${String(score.invented)} invented; ${String(score.rightCategories)} of ${String(score.categories)} categories right; ${String(score.rightAmounts)} of ${String(score.amounts)} amounts within ${String(CLOSE * 100)} %, ${String(score.far)} out by a factor of ${String(FAR)}; ${String(score.unsaid)} words missing from steps`);
  console.log(`  ${seconds.toFixed(0)} s, ${String(usage.input_tokens)} tokens in, ${String(usage.output_tokens)} out${price === undefined ? "" : `, $${((usage.input_tokens * price[0] + usage.output_tokens * price[1]) / 1_000_000).toFixed(3)}`}`);
}

function apiKey(): string {
  const key = Bun.env["GRAMSTOCK_AI_API_KEY"];
  if (key === undefined || key === "") {
    throw new Error("set GRAMSTOCK_AI_API_KEY, in .env.local or the shell");
  }
  return key;
}

if (!values.yes && !values["dry-run"]) {
  const recipes = files.reduce((sum, file) => sum + Cases.parse(JSON.parse(readFileSync(file, "utf8"))).recipes.length, 0);
  console.log(`Would ask ${models.join(" and ")} about ${String(recipes)} recipe(s): ${String(models.length * recipes)} requests, which cost money.`);
  console.log("Add --yes to do it, or --dry-run to try the flow without asking a model.");
} else {
  for (const model of models) {
    await run(model);
  }
}
