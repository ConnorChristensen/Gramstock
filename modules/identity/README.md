# identity

The household and its people ([A](../../docs/features/a-accounts-and-households/prd.md)). Sign-in, invitations and passwords aren't built: a [development mode](../../docs/decisions/architecture.md#2026-12-21-a-development-mode-stands-in-for-sign-in) stands in for them.

| Folder | What it holds |
|---|---|
| `src/` | `@gramstock/identity`: the rules, `createIdentity({ storage })`, and the HTTP router |
| `contract/` | `@gramstock/identity-contract`: records, inputs, refusal codes, events, HTTP routes, the storage port and its test suite |
| `adapters/memory/` | `@gramstock/identity-memory`: the storage port kept in memory |
| `adapters/sqlite/` | `@gramstock/identity-sqlite`: the storage port on SQLite through Drizzle, with its migrations |
| `ui/` | `@gramstock/identity-ui`: the settings cards ([ui/README.md](ui/README.md)) |
| `tests/` | the module's tests |

## What it does so far
- **Set up:** `setUp` makes the household and its first person, an organiser, if they aren't there, and never changes what is. Only the host calls it, at every start.
- **The household:** its name and time zone are read and changed. Its language and country are stored for the modules that will take defaults from them.
- **People:** you (`getMe`), and everyone: added (without a login, A5), listed, read, renamed, recoloured and removed. A removed person stays readable, so what they were part of still names them.
- **Who may:** reading needs `identity:read`, writing `identity:write`. Only an organiser changes the household or anyone else; a colour is changed by its person alone.
- **Refused:** an empty or too long name, a name a current person has (capitals ignored), an unknown time zone, removing yourself or the last organiser, changing a removed person, and an edit of something changed since it was read.
- **Colours:** a new person gets the first of the six that the fewest current people have.
- **Events:** `identity.household.created` and `.changed`, `identity.person.created`, `.changed` and `.archived`, kept 30 days.

## Not built yet
Sign-in, invitations, passwords and first run (A1, A2, J1): there are no users, so `identity_person.user_id` is always empty. Also each person's language (L2), private targets (A8), and changing the household's language and country.
