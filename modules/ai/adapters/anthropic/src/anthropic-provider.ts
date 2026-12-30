// The provider port on Anthropic's Messages API. A household's words go in the message and never in the output schema,
// which Anthropic caches apart from the message. Errors become a code: none carries what was sent or answered, or the key.
import Anthropic, { APIError, APIConnectionError } from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import type { z } from "zod";
import { ProviderFailure } from "@gramstock/ai-contract/provider";
import type { AiProvider, ProviderFailureCode, StopSignal, TokenUse } from "@gramstock/ai-contract/provider";
import { Answer, INSTRUCTIONS, messageOf } from "./recipe.ts";

/** A whole recipe takes a while to write; the whole call, retry included, ends after this. */
const TIMEOUT_MS = 120_000;

/** Not yet chosen by a test on real recipes (docs/decisions/product.md). */
export const DEFAULT_MODEL = "claude-sonnet-5-6";

function failureOf(error: unknown): ProviderFailureCode {
  if (error instanceof APIConnectionError || !(error instanceof APIError) || error.status === undefined) {
    return "unreachable";
  }
  if (error.status === 429 || error.status === 529) {
    return "rate_limited";
  }
  // Any other refusal of the request is the host's set-up: the key, the model or the account.
  return error.status < 500 ? "not_set_up" : "unreachable";
}

export interface AnthropicOptions {
  readonly apiKey: string;
  readonly model?: string | undefined;
  /** Tests answer in place of the API. */
  readonly fetch?: (url: string | URL | Request, init?: RequestInit) => Promise<Response>;
}

export function createAnthropicProvider(options: AnthropicOptions): AiProvider {
  return {
    name: "Anthropic",
    model: options.model ?? DEFAULT_MODEL,
    async readRecipe(request, signal) {
      const { answer, usage } = await askAnthropic(options, { instructions: INSTRUCTIONS, text: messageOf(request), answer: Answer }, signal);
      return { recipe: answer.recipe, usage };
    },
  };
}

/** One question, answered in the shape of `answer`; or a `ProviderFailure`. */
export async function askAnthropic<Answer extends z.ZodType>(options: AnthropicOptions, question: { readonly instructions: string; readonly text: string; readonly answer: Answer }, signal?: StopSignal): Promise<{ answer: z.output<Answer>; usage: TokenUse }> {
  const client = new Anthropic({
    apiKey: options.apiKey,
    // Set here so that nothing else in the environment changes who is asked, or logs what is sent.
    authToken: null,
    baseURL: "https://api.anthropic.com",
    logLevel: "off",
    maxRetries: 1,
    timeout: TIMEOUT_MS,
    ...(options.fetch === undefined ? {} : { fetch: options.fetch }),
  });
  let message;
  try {
    // One signal that ends the call when the caller stops it or when its time is up.
    const stop = new AbortController();
    if (signal?.aborted === true) {
      stop.abort();
    }
    signal?.addEventListener("abort", () => {
      stop.abort();
    });
    message = await client.messages.create({
      model: options.model ?? DEFAULT_MODEL,
      max_tokens: 16_000,
      system: question.instructions,
      messages: [{ role: "user", content: question.text }],
      output_config: { effort: "low", format: zodOutputFormat(question.answer) },
    }, { signal: AbortSignal.any([stop.signal, AbortSignal.timeout(TIMEOUT_MS)]) });
  } catch (error) {
    throw new ProviderFailure(failureOf(error));
  }
  // The stop reason first: a refusal or a cut-off answer is not the answer asked for.
  if (message.stop_reason === "refusal") {
    throw new ProviderFailure("declined");
  }
  if (message.stop_reason !== "end_turn") {
    throw new ProviderFailure("answer_invalid");
  }
  const text = message.content.flatMap((block) => (block.type === "text" ? [block.text] : [])).join("");
  return { answer: answerIn(text, question.answer), usage: { input_tokens: message.usage.input_tokens, output_tokens: message.usage.output_tokens } };
}

function answerIn<Answer extends z.ZodType>(text: string, shape: Answer): z.output<Answer> {
  try {
    const parsed = shape.safeParse(JSON.parse(text));
    if (parsed.success) {
      return parsed.data;
    }
  } catch {
    // Not JSON: the same as any other answer that isn't as asked.
  }
  throw new ProviderFailure("answer_invalid");
}
