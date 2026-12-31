// A1: after five wrong tries for a name, each further try waits longer, up to a minute. Tries for one name take turns,
// so that sending many at once gets no more of them through. A try is held rather than refused, so that nobody can
// lock someone else out; only when a queue is already waiting is another turned away. All of it is in memory, under
// the name as typed, whether or not someone has it, so it tells nothing about who exists.
import { fail } from "./support.ts";

const FREE_TRIES = 5;
const LONGEST_WAIT = 60_000;
/** A name's count is forgotten this long after its last try. */
const FORGET_AFTER = 3_600_000;
const NAMES_KEPT = 10_000;
/** How many tries for one name may be waiting for their turn. */
const QUEUE = 5;

interface Name {
  wrong: number;
  waiting: number;
  last: number;
  turn: Promise<unknown>;
}

export function createLimiter(sleep: (milliseconds: number) => Promise<void>, now: () => number) {
  const names = new Map<string, Name>();

  function entryOf(name: string): Name {
    const found = names.get(name);
    if (found !== undefined && (found.waiting > 0 || now() - found.last < FORGET_AFTER)) {
      return found;
    }
    names.delete(name);
    // The map keeps the order names were added in, so the oldest goes first.
    const [oldest] = names.keys();
    if (names.size >= NAMES_KEPT && oldest !== undefined) {
      names.delete(oldest);
    }
    const made: Name = { wrong: 0, waiting: 0, last: now(), turn: Promise.resolve() };
    names.set(name, made);
    return made;
  }

  /** Runs one try for a name in its turn, after its wait. `check` says null for a wrong one. */
  return async function attempt<Result>(name: string, check: () => Promise<Result | null>): Promise<Result | null> {
    const entry = entryOf(name);
    if (entry.waiting >= QUEUE) {
      fail({ code: "too_many_tries" });
    }
    entry.waiting += 1;
    const run = entry.turn.then(async () => {
      if (entry.wrong >= FREE_TRIES) {
        await sleep(Math.min(LONGEST_WAIT, 1000 * 2 ** (entry.wrong - FREE_TRIES)));
      }
      const result = await check();
      entry.wrong = result === null ? entry.wrong + 1 : 0;
      entry.last = now();
      return result;
    });
    entry.turn = run.catch(() => undefined);
    try {
      return await run;
    } finally {
      entry.waiting -= 1;
    }
  };
}
