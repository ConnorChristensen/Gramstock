# A. Accounts and households: data model

Part of the [Gramstock ERD](../../erd.md). Requirements: [prd.md](prd.md). Module: **identity**.

## Design notes
- A **user** is a login. A **person** is a member of a household: someone who appears in the plan. A person may have no user (A5: a child with a gram portion); a user has one person row, in the instance's one household (A6).
- **Credentials are separate from users** so a different sign-in method could be added later without changing users. Passwords are the only one (A1). The host authenticates and passes a verified user, person and household to every module.
- Nutrition on/off and targets (A4) belong to the **nutrition** module ([I](../i-targets-and-guidelines/erd.md)), not here. Identity knows nothing about food.
- **A person's name is theirs alone:** no two current people have the same one, capitals ignored, since the plan shows names and initials. A removed person's name is free again. Names are stored as typed (NFC, surrounding space removed, any script, L13), 1 to 40 characters. The household's name is 1 to 60.
- **A colour is one of six names**, not a colour code, so each theme can draw it readably: `blue`, `green`, `yellow`, `orange`, `pink`, `violet`. A new person gets the first that no current person has; when all six are taken, the one fewest have, the first on a tie (A11).
- A household's **time zone** is stored here because several modules need "what day is it for this household" (planner days, day-end snapshots, expiry). The host puts it in every request context (`time_zone`), so modules never ask identity.
- A household's **language and country** are stored here for the same reason: several modules take regional defaults from them (week start, energy unit, date-label wording, data sources). See [L](../l-languages-and-regions/erd.md).

```mermaid
erDiagram
  identity_user ||--o{ identity_credential : "signs in with"
  identity_household ||--o{ identity_person : has
  identity_user |o--o{ identity_person : "is"
  identity_household ||--o{ identity_invite : sends
  identity_person ||--o{ identity_invite : "invited by"
```

## Tables

### identity_instance
One row per instance.
| Field | Type | Notes |
|---|---|---|
| id | id | |
| name | text | shown on the sign-in page |

### identity_user
| Field | Type | Notes |
|---|---|---|
| id | id | |
| username | text | unique; signs in with it, and it is the name others see; any script, one name, not first and last (L13) |
| is_instance_admin | bool | the host's account: instance settings such as the AI provider (K) |
| locale | text | BCP 47 tag, e.g. `nl-NL`: the person's language and formats (L1–L3) |
| disabled_at | timestamp, null | set when an admin removes the user |

### identity_credential
How a user proves who they are. Owned by the auth adapter in use.
| Field | Type | Notes |
|---|---|---|
| id | id | |
| user_id | id → identity_user | |
| password_hash | text | A1 |

Sessions are the auth adapter's business and aren't part of the logical model.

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
| display_name | text | for a person with a login, their username; unique among current people, capitals ignored |
| colour | enum(blue, green, yellow, orange, pink, violet) | A11; shown behind the person's initial |
| role | enum(owner, member) | owners invite and remove members |
| archived_at | timestamp, null | left or removed (A2); kept so past plans still name them |

### identity_invite
| Field | Type | Notes |
|---|---|---|
| id | id | |
| invited_by | id → identity_person | |
| purpose | enum(join, new_password) | `join` makes a login (A2); `new_password` replaces the password of `for_person_id`'s user (A1) |
| token_hash | text | |
| for_person_id | id → identity_person, null | `join`: attaches a login to an existing member without one (A5 → full member); `new_password`: whose password is replaced |
| expires_at | timestamp | |
| accepted_at | timestamp, null | |

## Events
- `identity.household.created`: modules set up their household data.
- `identity.household.changed`: its name or time zone, so open screens update (ERD rule 6.11).
- `identity.person.created`, `identity.person.archived`: planner and nutrition add or hide the person.
- `identity.person.changed`: a name or colour.

## Open questions
1. **Does Better Auth fit?** How well it maps to one household, roles and the request context is *unverified* ([reuse.md](../../reuse.md)). Try it on its own before building on it: create the first account at setup, sign in with a username and password, and turn the session into a `RequestContext`, with every other sign-in method switched off.
