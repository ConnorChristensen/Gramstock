// The provider port on Anthropic's Messages API. A household's words go in the message and never in the output schema,
// which Anthropic caches apart from the message. Errors become a code: none carries what was sent or answered, or the key.
import Anthropic, { APIError, APIConnectionError } from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import type { z } from "zod";
import { ProviderFailure } from "@gramstock/ai-contract/provider";
import type { AiProvider, ProviderFailureCode, StopSignal, TokenUse } from "@gramstock/ai-contract/provider";
import { Answer, INSTRUCTIONS, LINK_INSTRUCTIONS, messageOf } from "./recipe.ts";

/** A whole recipe takes a while to write; the whole call, retry and continuations included, ends after this. */
const TIMEOUT_MS = 120_000;

/** How much of a page is read, so that a page full of comments doesn't cost without end. */
const MAX_PAGE_TOKENS = 50_000;

/** How often a paused answer is asked to go on. */
const MAX_PAUSES = 3;

/**
 * Anthropic's own tool, which opens the link: once, only the address in the message, never one found on the page,
 * and as it is, without code that filters it.
 */
const WEB_FETCH = {
  type: "web_fetch_20260318",
  name: "web_fetch",
  max_uses: 1,
  allowed_callers: ["direct"],
  max_content_tokens: MAX_PAGE_TOKENS,
  url_sources: { server_tool_results: { type: "none" } },
} satisfies Anthropic.Messages.WebFetchTool20260318;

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
      const link = request.source.kind === "link";
      const { answer, usage } = await askAnthropic(options, { instructions: link ? LINK_INSTRUCTIONS : INSTRUCTIONS, text: messageOf(request), answer: Answer, opensLink: link }, signal);
      return { recipe: answer.recipe, usage };
    },
  };
}

/** Why the page couldn't be read, from what the fetch gave back; null when it was opened. */
function fetchFailure(content: readonly Anthropic.Messages.ContentBlock[]): ProviderFailureCode | null {
  const results = content.flatMap((block) => (block.type === "web_fetch_tool_result" ? [block.content] : []));
  if (results.some((result) => result.type === "web_fetch_result")) {
    return null;
  }
  const errors = results.flatMap((result) => (result.type === "web_fetch_tool_result_error" ? [result.error_code] : []));
  if (errors.length === 0) {
    // Nothing was fetched at all, so whatever is answered isn't from the page.
    return "answer_invalid";
  }
  return errors.includes("too_many_requests") ? "rate_limited" : errors.includes("unavailable") ? "unreachable" : "page_unreadable";
}

export interface Question<Answer extends z.ZodType> {
  readonly instructions: string;
  readonly text: string;
  readonly answer: Answer;
  /** The text holds a link to open. */
  readonly opensLink?: boolean;
}

/** One question, answered in the shape of `answer`; or a `ProviderFailure`. */
export async function askAnthropic<Answer extends z.ZodType>(options: AnthropicOptions, question: Question<Answer>, signal?: StopSignal): Promise<{ answer: z.output<Answer>; usage: TokenUse }> {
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
  // One signal that ends the call when the caller stops it or when its time is up.
  const stop = new AbortController();
  if (signal?.aborted === true) {
    stop.abort();
  }
  signal?.addEventListener("abort", () => {
    stop.abort();
  });
  const ends = AbortSignal.any([stop.signal, AbortSignal.timeout(TIMEOUT_MS)]);
  // What was answered so far, which a paused answer is continued from.
  const content: Anthropic.Messages.ContentBlock[] = [];
  const usage = { input_tokens: 0, output_tokens: 0 };
  let message: Anthropic.Messages.Message;
  let pauses = 0;
  do {
    try {
      message = await client.messages.create(
        {
          model: options.model ?? DEFAULT_MODEL,
          max_tokens: 16_000,
          system: question.instructions,
          messages: [{ role: "user", content: question.text }, ...(content.length === 0 ? [] : [{ role: "assistant" as const, content }])],
          ...(question.opensLink === true ? { tools: [WEB_FETCH] } : {}),
          output_config: { effort: "low", format: zodOutputFormat(question.answer) },
        },
        { signal: ends },
      );
    } catch (error) {
      throw new ProviderFailure(failureOf(error));
    }
    content.push(...message.content);
    usage.input_tokens += message.usage.input_tokens;
    usage.output_tokens += message.usage.output_tokens;
    pauses += 1;
  } while (message.stop_reason === "pause_turn" && pauses <= MAX_PAUSES);
  // The stop reason first: a refusal or a cut-off answer is not the answer asked for.
  if (message.stop_reason === "refusal") {
    throw new ProviderFailure("declined");
  }
  const failed = question.opensLink === true ? fetchFailure(content) : null;
  if (failed !== null) {
    throw new ProviderFailure(failed);
  }
  if (message.stop_reason !== "end_turn") {
    throw new ProviderFailure("answer_invalid");
  }
  // The answer is the last text: what comes before a tool call is talk.
  const text = content.findLast((block) => block.type === "text");
  return { answer: answerIn(text?.type === "text" ? text.text : "", question.answer), usage };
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
