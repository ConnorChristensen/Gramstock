// The provider port (ERD: providers are adapters). It is given the lines and the category names and nothing else, so
// no adapter can send more. An adapter for a hosted API, a local model or a paid service implements it.

export interface MatchRequest {
  /** The pasted lines, numbered from 1 by their place here. */
  readonly lines: readonly string[];
  /** The names of the lowest-level categories, numbered from 1 by their place here. */
  readonly categories: readonly string[];
}

export interface TokenUse {
  readonly input_tokens: number;
  readonly output_tokens: number;
}

export interface MatchAnswer {
  /** For each line: `{ line, name, category }`, numbers as in the request. The module checks it. */
  readonly matches: unknown;
  /** What it cost, where the provider says. */
  readonly usage: TokenUse | null;
}

export interface FoodMatchProvider {
  /** Who answers, as the settings show it. */
  readonly name: string;
  readonly model: string;
  /** Throws `ProviderFailure` when there is no answer to check. */
  matchFoods(request: MatchRequest): Promise<MatchAnswer>;
}

/** `not_set_up`: the provider refuses the key, the model or the request as configured. */
export type ProviderFailureCode = "not_set_up" | "unreachable" | "rate_limited" | "declined" | "answer_invalid";

/** Why a provider gave no answer. It carries a code only: never what was sent, and never the key. */
export class ProviderFailure extends Error {
  readonly code: ProviderFailureCode;
  constructor(code: ProviderFailureCode) {
    super(code);
    this.name = "ProviderFailure";
    this.code = code;
  }
}
