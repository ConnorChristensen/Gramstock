// K6: how well a model matches pasted lines to foods, how long it takes and what it costs. It runs the host as it is
// (name matching, the category list, the check of the answer) on a throwaway database, one request per case file.
//
//   bun run ai:test-models                      says what it would do; spends nothing
//   bun run ai:test-models -- --dry-run         the whole flow with a model that answers nothing; spends nothing
//   bun run ai:test-models -- --yes             asks the real models, which costs money
//   --models a,b      which models (default: claude-sonnet-5-6,claude-opus-5-6)
//   --cases file      another case file, instead of the made-up ones in ai-cases/
//   --database file   take the foods from a copy of this database instead of the case file's; the file is only read
//
// A case file is `{ categories, products, cases }`. A category or product is `{ name, in? }`, `in` naming a category
// listed before it. A case is `{ line, expect }`: the food's name, a list of names that would do, or null for none.
// A household's own lines belong in a file outside the repository.
import { Database } from "bun:sqlite";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { z } from "zod";
import { createAnthropicProvider } from "@gramstock/ai-anthropic/anthropic-provider";
import { AiFailure } from "@gramstock/ai-contract/errors";
import type { FoodMatchProvider, TokenUse } from "@gramstock/ai-contract/provider";
import { FoodId, newId } from "@gramstock/shared/ids";
import { loadConfig } from "../src/config.ts";
import { createHost } from "../src/main.ts";

/** Dollars per million tokens, in and out, as Anthropic's pricing page had them on 2026-12-30. */
const PRICES: Readonly<Record<string, readonly [number, number]>> = {
  "claude-sonnet-5-6": [2, 10],
  "claude-opus-5-6": [4, 20],
};

const Food = z.object({ name: z.string(), in: z.string().optional() });
const Cases = z.object({
  categories: z.array(Food).default([]),
  products: z.array(Food).default([]),
  cases: z.array(z.object({ line: z.string(), expect: z.union([z.string(), z.array(z.string())]).nullable() })).min(1).max(100),
});
type Cases = z.infer<typeof Cases>;

const { values } = parseArgs({
  args: Bun.argv.slice(2),
  options: {
    yes: { type: "boolean", default: false },
    "dry-run": { type: "boolean", default: false },
    models: { type: "string", default: Object.keys(PRICES).join(",") },
    cases: { type: "string", multiple: true },
    database: { type: "string" },
  },
});
const models = values["dry-run"] ? ["dry-run"] : values.models.split(",");
const files = values.cases ?? ["en", "nl"].map((name) => join(import.meta.dir, "ai-cases", `${name}.json`));

const sent: string[] = [];
/** What the last request used. */
const used: TokenUse[] = [];

/** Answers that no line has a food, so the flow runs without a request. */
const silent: FoodMatchProvider = {
  name: "dry run",
  model: "dry-run",
  matchFoods: (request) => {
    sent.push(...request.lines);
    return Promise.resolve({ matches: request.lines.map((_line, index) => ({ line: index + 1, name: "", category: null })), usage: null });
  },
};

function providerOf(model: string): FoodMatchProvider {
  if (values["dry-run"]) {
    return silent;
  }
  const apiKey = Bun.env["GRAMSTOCK_AI_API_KEY"];
  if (apiKey === undefined || apiKey === "") {
    throw new Error("set GRAMSTOCK_AI_API_KEY, in .env.local or the shell");
  }
  const real = createAnthropicProvider({ apiKey, model });
  return {
    name: real.name,
    model,
    matchFoods: async (request) => {
      sent.push(...request.lines);
      const answer = await real.matchFoods(request);
      if (answer.usage !== null) {
        used.push(answer.usage);
      }
      return answer;
    },
  };
}

/** A copy of a database, made without writing to it. */
function copyOf(source: string, target: string): void {
  const database = new Database(resolve(source), { readonly: true });
  database.query("VACUUM INTO ?").run(target);
  database.close();
}

async function run(model: string, file: string): Promise<void> {
  const wanted: Cases = Cases.parse(JSON.parse(readFileSync(file, "utf8")));
  const folder = mkdtempSync(join(tmpdir(), "gramstock-ai-"));
  const path = join(folder, "test.sqlite");
  try {
    if (values.database !== undefined) {
      copyOf(values.database, path);
    }
    const config = loadConfig({ GRAMSTOCK_DEV_MODE: "1", DATABASE_URL: `file:${path}` });
    const host = await createHost(config, undefined, undefined, undefined, undefined, providerOf(model));
    const context = await host.contextOf();
    if (values.database === undefined) {
      const ids = new Map<string, FoodId>();
      for (const [kind, foods] of [["category", wanted.categories], ["product", wanted.products]] as const) {
        for (const food of foods) {
          const id = newId(FoodId);
          const parent = food.in === undefined ? null : ids.get(food.in);
          if (parent === undefined) {
            throw new Error(`${file}: "${food.in ?? ""}" is not a category listed before "${food.name}"`);
          }
          await host.catalog.createFood(context, { kind, id, name: food.name, measure: "g", parents: parent === null ? [] : [{ kind: "existing", id: parent }] });
          ids.set(food.name, id);
        }
      }
    }
    const settings = await host.ai.getSettings(context);
    await host.ai.updateSettings(context, { enabled: true, expected_updated_at: settings.updated_at });

    const lines = wanted.cases.map((entry) => entry.line);
    const { categories } = await host.ai.previewSuggestions(context, { lines });
    sent.length = 0;
    used.length = 0;
    const started = performance.now();
    const { suggestions } = await host.ai.suggestFoods(context, { lines });
    const seconds = (performance.now() - started) / 1000;
    const views = await host.catalog.getFoods(context, { ids: [...new Set(suggestions.flatMap((entry) => (entry.food_id === null ? [] : [entry.food_id])))] });
    const names = new Map(views.map((view) => [view.food.id, view.food.name]));

    console.log(`\n${model}, ${file}: ${String(sent.length)} of ${String(lines.length)} lines sent with ${String(categories.length)} category names`);
    let [matches, right, none, empty, wrong] = [0, 0, 0, 0, 0];
    for (const [index, entry] of wanted.cases.entries()) {
      const food = suggestions[index]?.food_id ?? null;
      const got = food === null ? null : (names.get(food) ?? "?");
      const accepted = entry.expect === null ? [] : [entry.expect].flat().map((name) => name.toLowerCase());
      const verdict = got === null ? (entry.expect === null ? "right" : "empty") : accepted.includes(got.toLowerCase()) ? "right" : "wrong";
      matches += entry.expect === null ? 0 : 1;
      none += entry.expect === null ? 1 : 0;
      right += verdict === "right" && entry.expect !== null ? 1 : 0;
      empty += verdict === "right" && entry.expect === null ? 1 : 0;
      wrong += verdict === "wrong" ? 1 : 0;
      console.log(`  ${verdict.padEnd(5)} ${entry.line}  →  ${got ?? "nothing"}${verdict === "right" ? "" : `  (expected ${entry.expect === null ? "nothing" : accepted.join(" or ")})`}`);
    }
    // The pass mark: at least 8 of 10 matches right, and every line with no food left empty.
    const passed = right >= 0.8 * matches && empty === none;
    console.log(`  ${passed ? "PASS" : "FAIL"}: ${String(right)} of ${String(matches)} matches right, ${String(empty)} of ${String(none)} "none" lines empty, ${String(wrong)} wrong`);
    const [usage] = used;
    const price = PRICES[model];
    console.log(`  ${seconds.toFixed(1)} s${usage === undefined ? "" : `, ${String(usage.input_tokens)} tokens in, ${String(usage.output_tokens)} out${price === undefined ? "" : `, $${((usage.input_tokens * price[0] + usage.output_tokens * price[1]) / 1_000_000).toFixed(4)}`}`}`);
    host.db.$client.close();
  } catch (error) {
    if (!(error instanceof AiFailure)) {
      throw error;
    }
    console.log(`\n${model}, ${file}: ${error.error.code}`);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

if (!values.yes && !values["dry-run"]) {
  console.log(`Would ask ${models.join(" and ")} about ${String(files.length)} case file(s): ${String(models.length * files.length)} requests, which cost money (a few cents each at most).`);
  console.log("Add --yes to do it, or --dry-run to try the flow without asking a model.");
} else {
  for (const model of models) {
    for (const file of files) {
      await run(model, file);
    }
  }
}
