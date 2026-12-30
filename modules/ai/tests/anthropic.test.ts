// The Anthropic adapter against a stand-in for the API: what it sends, and what each answer becomes. No real call.
import { expect, test } from "bun:test";
import { createAnthropicProvider, INSTRUCTIONS } from "@gramstock/ai-anthropic/anthropic-provider";
import { ProviderFailure } from "@gramstock/ai-contract/provider";

const REQUEST = { lines: ["1 test mystery"], categories: ["Test Herbs", "Test Spices"] };
const MATCHES = [{ line: 1, name: "test mystery", category: 2 }];

function standIn(status: number, body: unknown) {
  const sent: { url: string; body: unknown }[] = [];
  const provider = createAnthropicProvider({
    apiKey: "test-key-not-real",
    fetch: async (url, init) => {
      const request = url instanceof Request ? new Request(url, init) : new Request(String(url), init);
      sent.push({ url: request.url, body: await request.json() });
      return Response.json(body, { status, headers: { "retry-after-ms": "1" } });
    },
  });
  return { provider, sent };
}

const message = (stop_reason: string, text: string) => ({ id: "msg_test", type: "message", role: "assistant", model: "claude-sonnet-5-6", content: [{ type: "text", text }], stop_reason, stop_sequence: null, usage: { input_tokens: 12, output_tokens: 7 } });

async function failure(status: number, body: unknown): Promise<string> {
  try {
    await standIn(status, body).provider.matchFoods(REQUEST);
  } catch (error) {
    if (error instanceof ProviderFailure) {
      return error.code;
    }
    throw error;
  }
  return "answered";
}

test("it sends the instructions, the numbered names and lines, and nothing about them in the schema", async () => {
  const { provider, sent } = standIn(200, message("end_turn", JSON.stringify({ matches: MATCHES })));
  expect(await provider.matchFoods(REQUEST)).toEqual({ matches: MATCHES, usage: { input_tokens: 12, output_tokens: 7 } });
  expect(sent).toHaveLength(1);
  expect(sent[0]?.url).toBe("https://api.anthropic.com/v1/messages");
  expect(sent[0]?.body).toMatchObject({
    model: "claude-sonnet-5-6",
    system: INSTRUCTIONS,
    messages: [{ role: "user", content: "<categories>\n1. Test Herbs\n2. Test Spices\n</categories>\n\n<lines>\n1. 1 test mystery\n</lines>" }],
    output_config: { effort: "low", format: { type: "json_schema" } },
  });
  expect(JSON.stringify(sent[0]?.body).match(/Test Herbs|test mystery/gu)).toHaveLength(2);
});

test("a refusal, a cut-off answer and one that isn't as asked are told apart", async () => {
  expect(await failure(200, message("refusal", ""))).toBe("declined");
  expect(await failure(200, message("max_tokens", '{"matches":['))).toBe("answer_invalid");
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
