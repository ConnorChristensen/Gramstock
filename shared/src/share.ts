// Sharing what is in stock between several demands, so that nothing is counted twice (D7, E8). A product and a
// category holding it draw on the same stock, so matching the demands one after another could call a batch
// short that stock does cover. Each demand takes its sources in the order it prefers them, and may move an
// earlier demand to another of that one's sources, but never takes away from its total.
// Recipes' "cookable now" shares products' totals and stock's deductions share packages: one rule, so that
// a batch called cookable is never short when it is cooked.

// A source may be measured the other way from a demand (ml packages for a category in g, B8): `rate` says how
// much of the demand one unit of the source is. What a source holds and gives is in its own unit, what is wanted
// and covered in the demand's. Between sources of different densities wanted both in g and in ml this is not
// always the best sharing, but it never counts anything twice.

/** Something that needs an amount, and what it may take it from. Amounts are whole thousandths. */
export interface Demand<Key, Source> {
  readonly key: Key;
  readonly wanted: number;
  /** What it may draw on, the one to take first at the front. */
  readonly sources: readonly Source[];
  /** How many products it may draw on, and whether that is only the food itself: they decide who goes first. */
  readonly products: number;
  readonly exact: boolean;
  /** Left out when every source is measured as the demand is. */
  readonly rate?: (source: Source) => number;
}

/** How much of what a demand wants these amounts of its sources cover, in the demand's unit. */
export function coveredBy<Key, Source>(demand: Demand<Key, Source>, taken: ReadonlyMap<Source, number>): number {
  let sum = 0;
  // Rounding to a source's thousandths can leave less than one of them uncovered, which is not short.
  let slack = 0;
  for (const [source, amount] of taken) {
    const rate = demand.rate?.(source) ?? 1;
    sum += amount * rate;
    if (rate !== 1) {
      slack = Math.max(slack, rate);
    }
  }
  return demand.wanted - sum < slack ? demand.wanted : Math.round(sum);
}

/**
 * How much each demand gets from each source. `holds` says what each source has. Demands for an exact product
 * go first, then those with fewer products, else in the order given; so when there isn't enough, which demand
 * goes short doesn't depend on how the stock is split into sources.
 * A source in `lastResort` is used only for what the others can't cover between them, however they are shared (D7a).
 */
export function shareOut<Key, Source>(demands: readonly Demand<Key, Source>[], holds: ReadonlyMap<Source, number>, lastResort: ReadonlySet<Source> = new Set()): Map<Key, Map<Source, number>> {
  const left = new Map(holds);
  const sources = new Map(demands.map((demand) => [demand.key, demand.sources]));
  const byKey = new Map(demands.map((demand) => [demand.key, demand]));
  const rate = (key: Key, source: Source): number => byKey.get(key)?.rate?.(source) ?? 1;
  /** What each source has given to each demand. */
  const given = new Map<Source, Map<Key, number>>();
  const move = (source: Source, key: Key, amount: number): void => {
    const to = given.get(source) ?? new Map<Key, number>();
    to.set(key, (to.get(key) ?? 0) + amount);
    given.set(source, to);
  };

  /** A way to get more to `start`: through sources held by others, to one with something left. */
  const path = (start: Key, usable: (source: Source) => boolean): { key: Key; source: Source }[] | null => {
    const paths = new Map<Key, { key: Key; source: Source }[]>([[start, []]]);
    const tried = new Set<Source>();
    for (const [key, steps] of paths) {
      for (const source of sources.get(key) ?? []) {
        if (tried.has(source) || !usable(source)) {
          continue;
        }
        tried.add(source);
        const next = [...steps, { key, source }];
        if ((left.get(source) ?? 0) > 0) {
          return next;
        }
        for (const [holder, amount] of given.get(source) ?? []) {
          if (amount > 0 && !paths.has(holder)) {
            paths.set(holder, next);
          }
        }
      }
    }
    return null;
  };

  const order = [...demands].sort((a, b) => Number(b.exact) - Number(a.exact) || a.products - b.products);
  const covered = new Map<Key, number>();
  const cover = ({ key, wanted }: Demand<Key, Source>, usable: (source: Source) => boolean): void => {
    let got = covered.get(key) ?? 0;
    for (let found = path(key, usable); got < wanted && found !== null; found = path(key, usable)) {
      // For each step, how much of its source moves for one unit of the first step's.
      const factors: number[] = [];
      let factor = 1;
      for (const [index, step] of found.entries()) {
        const previous = found[index - 1];
        if (previous !== undefined) {
          factor *= rate(step.key, previous.source) / rate(step.key, step.source);
        }
        factors.push(factor);
      }
      const end = found.at(-1);
      const first = found[0];
      if (end === undefined || first === undefined) {
        break;
      }
      const unit = rate(key, first.source);
      // What can travel the whole way: what is wanted, what is left at the end, and what each holder along it has to give up.
      let amount = Math.min((wanted - got) / unit, (left.get(end.source) ?? 0) / factor);
      for (const [index, step] of found.entries()) {
        const previous = found[index - 1];
        if (previous !== undefined) {
          amount = Math.min(amount, (given.get(previous.source)?.get(step.key) ?? 0) / (factors[index - 1] ?? 1));
        }
      }
      const moved = Math.round(amount);
      // Less than a thousandth of the source is left to cover: `coveredBy` calls that covered.
      if (moved <= 0) {
        break;
      }
      const amounts = factors.map((each, index) => {
        const step = found[index];
        const next = found[index + 1];
        const most = next !== undefined ? (given.get(step?.source ?? end.source)?.get(next.key) ?? 0) : (left.get(end.source) ?? 0);
        return Math.min(Math.round(moved * each), most);
      });
      left.set(end.source, (left.get(end.source) ?? 0) - (amounts.at(-1) ?? 0));
      for (const [index, step] of found.entries()) {
        const previous = found[index - 1];
        if (previous !== undefined) {
          move(previous.source, step.key, -(amounts[index - 1] ?? 0));
        }
        move(step.source, step.key, amounts[index] ?? 0);
      }
      got += moved * unit;
    }
    covered.set(key, got);
  };
  for (const demand of order) {
    cover(demand, (source) => !lastResort.has(source));
  }
  if (lastResort.size > 0) {
    for (const demand of order) {
      cover(demand, () => true);
    }
  }

  const taken = new Map<Key, Map<Source, number>>(demands.map((demand) => [demand.key, new Map()]));
  // In each demand's own order of preference.
  for (const demand of demands) {
    for (const source of demand.sources) {
      const amount = given.get(source)?.get(demand.key) ?? 0;
      if (amount > 0) {
        taken.get(demand.key)?.set(source, amount);
      }
    }
  }
  return taken;
}
