// Secret tokens (A1, D17): a session's cookie, a link and the scanner's key. 256 random bits, of which only the
// SHA-256 hash is kept: a fast hash is enough, since a token can't be guessed, and it lets a row be looked up by it.
// Uses only the web-standard `crypto`, read from globalThis so this file needs no DOM or Node type definitions.

interface WebCrypto {
  getRandomValues(array: Uint8Array): Uint8Array;
  readonly subtle: { digest(algorithm: string, data: Uint8Array): Promise<ArrayBuffer> };
}

function isWebCrypto(value: unknown): value is WebCrypto {
  return typeof value === "object" && value !== null && "getRandomValues" in value && "subtle" in value;
}

function webCrypto(): WebCrypto {
  const web: unknown = Reflect.get(globalThis, "crypto");
  if (!isWebCrypto(web)) {
    throw new Error("this runtime has no web crypto: cannot make or hash a token");
  }
  return web;
}

function hex(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

/** A new token, safe in a URL and a cookie. */
export function newToken(): string {
  return hex(webCrypto().getRandomValues(new Uint8Array(32)));
}

/** What is kept of a token. */
export async function hashToken(token: string): Promise<string> {
  // Percent-encoded first, so every character is one byte whatever was sent.
  const bytes = Uint8Array.from(encodeURIComponent(token), (character) => character.charCodeAt(0));
  return hex(new Uint8Array(await webCrypto().subtle.digest("SHA-256", bytes)));
}
