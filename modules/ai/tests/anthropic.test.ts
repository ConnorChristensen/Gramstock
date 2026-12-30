// The Anthropic adapter against a stand-in for the API: what it sends, and what each answer becomes. No real call.
import { expect, test } from "bun:test";
import { z } from "zod";
import { askAnthropic, createAnthropicProvider } from "@gramstock/ai-anthropic/anthropic-provider";
import { INSTRUCTIONS } from "@gramstock/ai-anthropic/recipe";
import { ProviderFailure } from "@gramstock/ai-contract/provider";

const Answer = z.object({ colour: z.string() });

function standIn(status: number, body: unknown) {
  const sent: { url: string; body: unknown }[] = [];
  const options = {
    apiKey: "test-key-not-real",
    fetch: async (url: string | URL | Request, init?: RequestInit) => {
      const request = url instanceof Request ? new Request(url, init) : new Request(String(url), init);
      sent.push({ url: request.url, body: await request.json() });
      return Response.json(body, { status, headers: { "retry-after-ms": "1" } });
    },
  };
  return { options, ask: () => askAnthropic(options, { instructions: "Name the colour.", text: "test sky", answer: Answer }), sent };
}

const message = (stop_reason: string, text: string) => ({ id: "msg_test", type: "message", role: "assistant", model: "claude-sonnet-5-6", content: [{ type: "text", text }], stop_reason, stop_sequence: null, usage: { input_tokens: 12, output_tokens: 7 } });

async function failure(status: number, body: unknown): Promise<string> {
  try {
    await standIn(status, body).ask();
  } catch (error) {
    if (error instanceof ProviderFailure) {
      return error.code;
    }
    throw error;
  }
  return "answered";
}

test("the settings can name the model, and there is a default", () => {
  expect(createAnthropicProvider({ apiKey: "test-key-not-real" })).toMatchObject({ name: "Anthropic", model: "claude-sonnet-5-6" });
  expect(createAnthropicProvider({ apiKey: "test-key-not-real", model: "test-model" }).model).toBe("test-model");
});

test("it sends the instructions and the text, and nothing of the text in the schema", async () => {
  const { ask, sent } = standIn(200, message("end_turn", '{"colour":"blue"}'));
  expect(await ask()).toEqual({ answer: { colour: "blue" }, usage: { input_tokens: 12, output_tokens: 7 } });
  expect(sent).toHaveLength(1);
  expect(sent[0]?.url).toBe("https://api.anthropic.com/v1/messages");
  expect(sent[0]?.body).toMatchObject({
    model: "claude-sonnet-5-6",
    system: "Name the colour.",
    messages: [{ role: "user", content: "test sky" }],
    output_config: { effort: "low", format: { type: "json_schema" } },
  });
  expect(JSON.stringify(sent[0]?.body).match(/test sky/gu)).toHaveLength(1);
});

test("a refusal, a cut-off answer and one that isn't as asked are told apart", async () => {
  expect(await failure(200, message("refusal", ""))).toBe("declined");
  expect(await failure(200, message("max_tokens", '{"colour":'))).toBe("answer_invalid");
  expect(await failure(200, message("end_turn", "not json"))).toBe("answer_invalid");
  expect(await failure(200, message("end_turn", "{}"))).toBe("answer_invalid");
});

test.each([
  [401, "not_set_up"],
  [404, "not_set_up"],
  [429, "rate_limited"],
  [529, "rate_limited"],
  [500, "unreachable"],
] as const)("status %i is %s", async (status, code) => {
  expect(await failure(status, { type: "error", error: { type: "test_error", message: "test" } })).toBe(code);
});

test("K7: reading a recipe sends the categories, numbered, and the text, in the message only", async () => {
  const { options, sent } = standIn(200, message("end_turn", '{"recipe":null}'));
  const provider = createAnthropicProvider(options);
  const request = { source: { kind: "text" as const, text: "Test recipe text" }, categories: [{ name: "Test Flour", measure: "g" as const }, { name: "Test Oil", measure: "ml" as const }] };
  expect(await provider.readRecipe(request)).toEqual({ recipe: null, usage: { input_tokens: 12, output_tokens: 7 } });
  expect(sent[0]?.body).toMatchObject({
    system: INSTRUCTIONS,
    messages: [{ role: "user", content: "Categories:\n1. Test Flour (g)\n2. Test Oil (ml)\n\n<recipe>\nTest recipe text\n</recipe>" }],
  });
  expect(JSON.stringify(sent[0]?.body).match(/Test (Flour|recipe text)/gu)).toHaveLength(2);
});

test("a call that is stopped ends", async () => {
  const stop = new AbortController();
  const provider = createAnthropicProvider({
    apiKey: "test-key-not-real",
    fetch: (_url, init) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => {
          reject(new DOMException("stopped", "AbortError"));
        });
        stop.abort();
      }),
  });
  await expect(provider.readRecipe({ source: { kind: "text", text: "Test" }, categories: [] }, stop.signal)).rejects.toBeInstanceOf(ProviderFailure);
});
