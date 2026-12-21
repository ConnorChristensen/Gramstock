// One thing at a time. A SQLite connection runs one transaction at a time, but a module's work inside a
// transaction awaits between statements, so two transactions on one connection would interleave unless
// something makes them wait. The host makes one serializer per connection and gives it to every storage
// adapter that uses the connection, so adapters of different modules queue behind each other too.
// Work run through a serializer must not start another run through the same one and wait for it: that
// would wait for itself.

/** Runs `work` after everything given to it before has finished, whether that succeeded or failed. */
export type Serializer = <Result>(work: () => Promise<Result>) => Promise<Result>;

export function createSerializer(): Serializer {
  let tail: Promise<unknown> = Promise.resolve();
  return <Result>(work: () => Promise<Result>): Promise<Result> => {
    const result = tail.then(work, work);
    tail = result.catch(() => undefined);
    return result;
  };
}
