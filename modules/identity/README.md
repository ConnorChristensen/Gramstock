# identity

The household and its people ([A](../../docs/features/a-accounts-and-households/prd.md)). Sign-in, invitations and passwords aren't built: a [development mode](../../docs/decisions/architecture.md#2026-12-21-a-development-mode-stands-in-for-sign-in) stands in for them.

| Folder | What it holds |
|---|---|
| `contract/` | `@gramstock/identity-contract`: records, inputs, refusal codes, events, HTTP routes, the storage port and its test suite |
