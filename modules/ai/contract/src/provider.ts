// The provider port (ERD: providers are adapters). An adapter for a hosted API, a local model or a paid service
// implements it. Each AI feature adds its own operation, whose input is all that an adapter can send.

export interface AiProvider {
  /** Who answers, as the settings show it. */
  readonly name: string;
  readonly model: string;
}

export interface TokenUse {
  readonly input_tokens: number;
  readonly output_tokens: number;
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
