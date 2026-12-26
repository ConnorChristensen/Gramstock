// E1, E11: where a recipe's ingredients are listed together, a food named by several lines is listed once.

/** The lines of each food, in the order the foods are first used. A line with no food yet stands alone. */
export function byFood<Line extends { readonly food_id: string | null }>(lines: readonly Line[]): [Line, ...Line[]][] {
  const groups = new Map<string | Line, [Line, ...Line[]]>();
  for (const line of lines) {
    const key = line.food_id ?? line;
    const group = groups.get(key);
    if (group === undefined) {
      groups.set(key, [line]);
    } else {
      group.push(line);
    }
  }
  return [...groups.values()];
}

/** Amounts added up to the thousandth, as fine as one is stored, so that 0.1 and 0.2 make 0.3. */
export function sum(amounts: readonly number[]): number {
  return Math.round(amounts.reduce((total, amount) => total + amount, 0) * 1000) / 1000;
}
