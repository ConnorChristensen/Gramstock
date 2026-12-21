# A. Accounts and households: data model

Part of the [Gramstock ERD](../../erd.md). Requirements: [prd.md](prd.md). Module: **identity**.

## Design notes
- A **user** is a login. A **person** is a member of a household: someone who appears in the plan. A person may have no user (A5: a child with a gram portion); a user has one person row per household they belong to, which also covers A9 later without a schema change.
- **Credentials are separate from users** so the auth method can be swapped (password, magic link, OIDC later, A10) or replaced by a hosting provider's own sign-in. The host authenticates and passes a verified user, person and household to every module.
- Nutrition on/off and targets (A4) belong to the **nutrition** module ([I](../i-targets-and-guidelines/erd.md)), not here. Identity knows nothing about food.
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
One row per instance (A7).
| Field | Type | Notes |
|---|---|---|
| id | id | |
| signup_mode | enum(open, invite_only, closed) | A7 |
| name | text | shown on the sign-in page |

### identity_user
| Field | Type | Notes |
|---|---|---|
| id | id | |
| email | text | unique, stored lower-case |
| display_name | text | any script; one name, not first and last (L13) |
| is_instance_admin | bool | A7 |
| locale | text | BCP 47 tag, e.g. `nl-NL`: the person's language and formats (L1–L3) |
| disabled_at | timestamp, null | set when an admin removes the user |

### identity_credential
How a user proves who they are. Owned by the auth adapter in use.
| Field | Type | Notes |
|---|---|---|
| id | id | |
| user_id | id → identity_user | |
| kind | enum(password, magic_link, oidc) | `oidc` is later (A10) |
| secret_hash | text, null | password hash, or hash of a pending magic-link token |
| provider | text, null | OIDC issuer |
| subject | text, null | OIDC subject; unique with `provider` |
| expires_at | timestamp, null | magic-link tokens |

Sessions are the auth adapter's business and aren't part of the logical model.

### identity_household
| Field | Type | Notes |
|---|---|---|
| id | id | |
| name | text | |
| time_zone | text | IANA name, e.g. `Europe/London` |
| locale | text | BCP 47 tag; default language for household-wide text such as default slot names and emails to people not yet signed up (L2, L8) |
| country | text | ISO 3166-1 alpha-2, e.g. `NL`; regional defaults and data sources (L2, L4, L5, L9, L10) |
| archived_at | timestamp, null | an admin removed it (A7); data kept until purged |

### identity_person
A member of a household, with or without a login.
| Field | Type | Notes |
|---|---|---|
| id | id | |
| household_id | id → identity_household | |
| user_id | id → identity_user, null | null for members without a login (A5); unique with `household_id` |
| display_name | text | |
| role | enum(owner, member) | owners invite and remove members |
| archived_at | timestamp, null | left or removed (A2); kept so past plans still name them |

### identity_invite
| Field | Type | Notes |
|---|---|---|
| id | id | |
| household_id | id → identity_household | |
| invited_by | id → identity_person | |
| email | text, null | null for a shareable link |
| token_hash | text | |
| for_person_id | id → identity_person, null | lets a login be attached to an existing member without one (A5 → full member) |
| expires_at | timestamp | |
| accepted_at | timestamp, null | |

## Events
- `identity.household.created`, `identity.household.archived`: modules set up or hide their household data.
- `identity.person.created`, `identity.person.archived`: planner and nutrition add or hide the person.

## Purging a household
When an admin purges an archived household, the host's **purge workflow** ([overview](../../erd.md#12-running-across-processes-events-request-context-workflows)) calls every installed module's repeat-safe purge for that household, then identity deletes the household, its people and its invites. Users who belong to no other household are deleted too.
