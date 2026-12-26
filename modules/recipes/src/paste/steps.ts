// The pasted steps box as steps (E9a), their text untouched: blank lines separate them, and with no blank line
// anywhere each line is one, as most sites give them.

export interface PastedSteps {
  readonly steps: readonly string[];
  /** What separated them. */
  readonly by: "paragraphs" | "lines";
}

export function readSteps(box: string): PastedSteps {
  const text = box.replace(/\r\n|\r/gu, "\n").trim();
  const by = /\n[^\S\n]*\n/u.test(text) ? "paragraphs" : "lines";
  const steps = text
    .split(by === "paragraphs" ? /\n(?:[^\S\n]*\n)+/u : /\n/u)
    .map((step) => step.trim())
    .filter((step) => step !== "");
  return { steps, by };
}
