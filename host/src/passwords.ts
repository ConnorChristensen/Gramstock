// Identity's password hashing (A1): Argon2id, as `Bun.password` does it, with its default cost.
import type { PasswordHasher } from "@gramstock/identity-contract/passwords";

export const passwords: PasswordHasher = {
  hash: (password) => Bun.password.hash(password, { algorithm: "argon2id" }),
  verify: (password, hash) => Bun.password.verify(password, hash),
};
