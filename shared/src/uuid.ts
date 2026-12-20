// UUIDv7 generation (ERD section 6, rule 1). IDs are time-ordered, so sorting them sorts by creation,
// which the event streams rely on (ERD section 12). Within one millisecond, and if the clock steps
// back, a counter keeps every ID larger than the one before (RFC 9562, section 6.2, method 1).
// Uses only the web-standard `crypto`, so it runs on Bun and Node.js alike.

/** Where a generator gets the time and randomness from. Tests pass fixed ones. */
export interface IdSource {
  /** Milliseconds since the Unix epoch. */
  readonly now: () => number;
  /** `length` cryptographically secure random bytes. */
  readonly randomBytes: (length: number) => Uint8Array;
}

const MAX_TIMESTAMP = 0xffff_ffff_ffff; // 48 bits
const COUNTER_BITS = 12;
const MAX_COUNTER = (1 << COUNTER_BITS) - 1;
/** Counters start below half of the range, so a burst within one millisecond has room to count up. */
const COUNTER_SEED_LIMIT = 1 << (COUNTER_BITS - 1);

/** A generator of UUIDv7 strings, each larger than the one before it. */
export function createUuidv7Generator(source: IdSource): () => string {
  let lastMs = -1;
  let counter = 0;

  const seedCounter = (): number => {
    const bytes = source.randomBytes(2);
    const raw = ((bytes[0] ?? 0) << 8) | (bytes[1] ?? 0);
    return raw % COUNTER_SEED_LIMIT;
  };

  return () => {
    const now = source.now();
    if (!Number.isSafeInteger(now) || now < 0 || now > MAX_TIMESTAMP) {
      throw new RangeError(`clock is outside the 48-bit UUIDv7 range: ${String(now)}`);
    }
    if (now > lastMs) {
      lastMs = now;
      counter = seedCounter();
    } else if (counter < MAX_COUNTER) {
      // Same millisecond, or the clock stepped back: keep the last timestamp and count up.
      counter += 1;
    } else {
      // The counter is used up: borrow the next millisecond.
      lastMs += 1;
      counter = seedCounter();
    }

    const bytes = new Uint8Array(16);
    bytes.set(source.randomBytes(16)); // bytes 8..15 stay random; the rest is overwritten below
    // 48-bit timestamp, big-endian. Division, not shifts: shifts would wrap at 32 bits.
    for (let i = 0; i < 6; i += 1) {
      bytes[i] = Math.floor(lastMs / 2 ** (8 * (5 - i))) & 0xff;
    }
    bytes[6] = 0x70 | (counter >> 8); // version 7, then the top 4 bits of the counter
    bytes[7] = counter & 0xff;
    bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80; // variant 10
    return formatUuid(bytes);
  };
}

function formatUuid(bytes: Uint8Array): string {
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

interface RandomSource {
  getRandomValues(array: Uint8Array): Uint8Array;
}

function isRandomSource(value: unknown): value is RandomSource {
  return typeof value === "object" && value !== null && "getRandomValues" in value && typeof value.getRandomValues === "function";
}

function systemRandomBytes(length: number): Uint8Array {
  // Read from globalThis rather than naming `crypto`, so this file needs no DOM or Node type definitions.
  const web: unknown = Reflect.get(globalThis, "crypto");
  if (!isRandomSource(web)) {
    throw new Error("this runtime has no web crypto: cannot make secure random IDs");
  }
  return web.getRandomValues(new Uint8Array(length));
}

const systemGenerator = createUuidv7Generator({ now: () => Date.now(), randomBytes: systemRandomBytes });

/** A new UUIDv7, larger than every one this process made before. */
export function uuidv7(): string {
  return systemGenerator();
}
