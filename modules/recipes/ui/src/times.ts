// The multiplier on a recipe's or a template's page (E7, E12): any number above 0 with at most 3 decimals, and buttons to the next whole number.

/** What was typed, with a point or a comma; null when it isn't a number above 0. */
export function readTimes(text: string): number | null {
  const trimmed = text.trim();
  const times = /^(?:\d+(?:[.,]\d{0,3})?|[.,]\d{1,3})$/u.test(trimmed) ? Number(trimmed.replace(",", ".")) : 0;
  return times > 0 ? times : null;
}

/** Less than 1x is only typed. */
export const timesDown = (times: number): number => Math.max(1, Math.ceil(times) - 1);
export const timesUp = (times: number): number => Math.floor(times) + 1;

/** An amount this many times, without the leftovers of floating point. */
export const timesAmount = (each: number, times: number): number => Number((each * times).toFixed(3));
