// The port identity hashes passwords through (A1): the host fills it with its runtime's Argon2id, so the module
// doesn't depend on one. Both take time on purpose; the module never calls them inside a storage transaction.

export interface PasswordHasher {
  /** A salted hash that holds what `verify` needs. */
  hash(password: string): Promise<string>;
  verify(password: string, hash: string): Promise<boolean>;
}
