// The provider port (ERD: providers are adapters). An adapter for a hosted API, a local model or a paid service
// implements it. Each AI feature adds its own operation, whose input is all that an adapter can send.

import type { Measure } from "@gramstock/shared/amounts/shared";

export interface AiProvider {
  /** Who answers, as the settings show it. */
  readonly name: string;
  readonly model: string;
  /**
   * K7: reads a recipe out of what was given. The answer is not yet checked, and `recipe` is null when none was
   * found. `signal` stops the call.
   */
  readRecipe(request: RecipeRequest, signal?: StopSignal): Promise<{ readonly recipe: unknown; readonly usage: TokenUse }>;
}

/** The part of an `AbortSignal` this port uses, which needs neither Node's nor the browser's types. */
export interface StopSignal {
  readonly aborted: boolean;
  addEventListener(type: "abort", listener: () => void): void;
}

/** K7: all that reading a recipe sends, besides an adapter's fixed instructions. */
export interface RecipeRequest {
  readonly source: { readonly kind: "text"; readonly text: string } | { readonly kind: "link"; readonly url: string };
  /** The household's categories. An answer names one by its place in this list, from 1. */
  readonly categories: readonly { readonly name: string; readonly measure: Measure }[];
}

export interface TokenUse {
  readonly input_tokens: number;
  readonly output_tokens: number;
}

/** `not_set_up`: the provider refuses the key, the model or the request as configured. `page_unreadable`: it couldn't open the link. */
export type ProviderFailureCode = "not_set_up" | "unreachable" | "rate_limited" | "declined" | "answer_invalid" | "page_unreadable";

/** Why a provider gave no answer. It carries a code only: never what was sent, and never the key. */
export class ProviderFailure extends Error {
  readonly code: ProviderFailureCode;
  constructor(code: ProviderFailureCode) {
    super(code);
    this.name = "ProviderFailure";
    this.code = code;
  }
}
