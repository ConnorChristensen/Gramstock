# identity

The household, its people and how they sign in ([A](../../docs/features/a-accounts-and-households/prd.md)).

| Folder | What it holds |
|---|---|
| `src/` | `@gramstock/identity`: the rules, `createIdentity({ storage, passwords, sleep })`, and the HTTP router |
| `contract/` | `@gramstock/identity-contract`: records, inputs, refusal codes, events, HTTP routes, the storage and password ports and the storage test suite |
| `adapters/memory/` | `@gramstock/identity-memory`: the storage port kept in memory |
| `adapters/sqlite/` | `@gramstock/identity-sqlite`: the storage port on SQLite through Drizzle, with its migrations |
| `ui/` | `@gramstock/identity-ui`: the settings cards and the sign-in and link forms ([ui/README.md](ui/README.md)) |
| `tests/` | the module's tests |

## What it does so far
- **Set up:** `setUp` makes the household if there is none and its first person, an organiser, if it has nobody, and never changes what is. Only the host calls it, at every start.
- **The household:** its name and time zone are read and changed. Its language and country are stored for the modules that will take defaults from them.
- **People:** you (`getMe`), and everyone: added (without a login, A5), listed, read, renamed, recoloured and removed. A removed person stays readable, so what they were part of still names them.
- **Who may:** reading needs `identity:read`, writing `identity:write`. Only an organiser changes the household or anyone else; a colour is changed by its person alone.
- **Refused:** an empty or too long name, a name a current person has (capitals ignored), an unknown time zone, removing yourself or the last organiser, changing a removed person, and an edit of something changed since it was read.
- **Colours:** a new person gets the first of the six that the fewest current people have.
- **Links (A1, A2):** an organiser makes one for someone new, for a person without a login or for a new password, lists the unused ones and withdraws them. `serverLink` is the same for the command on the server. A link works once, for 7 days; there is one unused link per person; asking again with an unused link's ID replaces its token.
- **Signing in:** by the person's name, capitals ignored, and password. A wrong name and a wrong password get one answer and take about as long. After 5 wrong tries for a name each further try is held longer, up to a minute; only 5 may wait at once. This is kept in memory, so a restart forgets it.
- **Sessions:** 90 days from the last use, noted at most once a day. Signing out ends one; removing a person ends all of theirs, their links and the links they made; a new password from a link ends all of theirs; one changed in settings ends the others.
- **Secrets:** passwords are kept as the hasher's hashes, tokens as SHA-256 hashes. None is in an event or a refusal. Passwords are hashed outside storage transactions, so a slow hash holds nobody up.
- **Events:** `identity.household.created` and `.changed`, `identity.person.created`, `.changed` and `.archived`, `identity.invite.changed`, kept 30 days.

## Not built yet
First run (J1), leaving the household, making a member an organiser, a list of signed-in devices, each person's language (L2), private targets (A8), and changing the household's language and country.
