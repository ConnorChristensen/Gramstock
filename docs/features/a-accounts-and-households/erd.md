# A. Accounts and households: data model

Part of the [Gramstock ERD](../../erd.md). Requirements: [prd.md](prd.md). Module: **identity**.

## Design notes
- A **user** is a login. A **person** is a member of a household: someone who appears in the plan. A person may have no user (A5: a child with a gram portion); a user has one person row, in the instance's one household (A6).
- **Credentials are separate from users** so a different sign-in method could be added later without changing users. Passwords are the only one (A1), kept as Argon2id hashes, 8 to 1,000 characters ([decision](../../decisions/architecture.md#2026-12-31-sign-in-is-our-own-code-on-buns-password-hashing)). Identity checks the password and the session; the host sets the cookie and passes a verified user, person and household to every module.
- **The username is the person's name,** stored once, on `identity_person` ([decision](../../decisions/product.md#2026-12-31-a-persons-username-is-their-name-stored-once)). Signing in looks for a current person with that name, capitals ignored, who has a user.
- **Tokens are stored only as hashes:** a session's, which the browser keeps in a cookie, and a link's. Neither can be shown again. Passwords, tokens and hashes are never in an event, a log, an error or an answer.
- **One unused link per person:** making a new one ends the old. Removing a person ends their sessions, their link and the links they made. A new password chosen from a link ends all their sessions; one changed in settings ends all but the one in use, and withdraws their unused link.
- Nutrition on/off and targets (A4) belong to the **nutrition** module ([I](../i-targets-and-guidelines/erd.md)), not here. Identity knows nothing about food.
- **A person's name is theirs alone:** no two current people have the same one, capitals ignored, since the plan shows names and initials. A removed person's name is free again. Names are stored as typed (NFC, surrounding space removed, any script, L13), 1 to 40 characters. The household's name is 1 to 60.
- **A colour is one of six names**, not a colour code, so each theme can draw it readably: `blue`, `green`, `yellow`, `orange`, `pink`, `violet`. A new person gets the first that no current person has; when all six are taken, the one fewest have, the first on a tie (A11).
- A household's **time zone** is stored here because several modules need "what day is it for this household" (planner days, day-end snapshots, expiry). The host puts it in every request context (`time_zone`), so modules never ask identity.
- A household's **language and country** are stored here for the same reason: several modules take regional defaults from them (week start, energy unit, date-label wording, data sources). See [L](../l-languages-and-regions/erd.md).

```mermaid
erDiagram
  identity_user ||--o{ identity_credential : "signs in with"
  identity_user ||--o{ identity_session : "is signed in on"
  identity_household ||--o{ identity_person : has
  identity_user |o--o{ identity_person : "is"
  identity_household ||--o{ identity_invite : sends
  identity_person ||--o{ identity_invite : "invited by"
```

## Tables

### identity_user
A login. The name it signs in with is its person's.
| Field | Type | Notes |
|---|---|---|
| id | id | |
| locale | text | BCP 47 tag, e.g. `nl-NL`: the person's language and formats (L1–L3) |

### identity_credential
How a user proves who they are.
| Field | Type | Notes |
|---|---|---|
| id | id | |
| user_id | id → identity_user | unique |
| password_hash | text | A1 |

### identity_session
A device that is signed in (A1).
| Field | Type | Notes |
|---|---|---|
| id | id | |
| user_id | id → identity_user | |
| token_hash | text | unique |
| last_used_at | timestamp | noted at most once a day, so reading a screen isn't a write each time |
| expires_at | timestamp | 90 days after `last_used_at` |

### identity_household
One row per instance (A6).
| Field | Type | Notes |
|---|---|---|
| id | id | |
| name | text | |
| time_zone | text | IANA name, e.g. `Europe/London` |
| locale | text | BCP 47 tag; default language for household-wide text such as default slot names and the invitation page for someone not yet signed up (L2, L8) |
| country | text | ISO 3166-1 alpha-2, e.g. `NL`; regional defaults and data sources (L2, L4, L5, L9, L10) |

### identity_person
A member of a household, with or without a login.
| Field | Type | Notes |
|---|---|---|
| id | id | |
| user_id | id → identity_user, null | null for members without a login (A5); unique |
| display_name | text | for a person with a login, also their username; unique among current people, capitals ignored; any script, one name, not first and last (L13) |
| colour | enum(blue, green, yellow, orange, pink, violet) | A11; shown behind the person's initial |
| role | enum(owner, member) | owners invite and remove members |
| archived_at | timestamp, null | left or removed (A2); kept so past plans still name them |

### identity_invite
| Field | Type | Notes |
|---|---|---|
| id | id | |
| invited_by | id → identity_person, null | null for a link made by the command on the server |
| purpose | enum(join, new_password) | `join` makes a login (A2); `new_password` replaces the password of `for_person_id`'s user (A1) |
| token_hash | text | unique |
| for_person_id | id → identity_person, null | `join`: attaches a login to an existing member without one (A5 → full member); `new_password`: whose password is replaced |
| expires_at | timestamp | 7 days after it is made |
| accepted_at | timestamp, null | used: it works once |
| withdrawn_at | timestamp, null | by an organiser, or because a newer link replaced it |

## Events
- `identity.household.created`: modules set up their household data.
- `identity.household.changed`: its name or time zone, so open screens update (ERD rule 6.11).
- `identity.person.created`, `identity.person.archived`: planner and nutrition add or hide the person.
- `identity.person.changed`: a name or colour.
- `identity.invite.changed`: a link was made, replaced, used or withdrawn, so open member lists update.
