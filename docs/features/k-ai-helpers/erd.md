# K. AI helpers: data model

Part of the [Gramstock ERD](../../erd.md). Requirements: [prd.md](prd.md). Module: **ai**. Built so far: K6, with `ai_household_settings`. The rest is later (L).

## Design notes
- **What a provider gets is fixed by its port.** `FoodMatchProvider` takes the pasted lines and the category names, so no adapter can send more. The module checks the answer: each line exactly once, and each category number in the list.
- **The first adapter is Anthropic's** (`modules/ai/adapters/anthropic`): the Messages API with structured output. The category names are in the message, never in the schema, which Anthropic [caches apart](https://platform.claude.com/docs/en/build-with-claude/structured-outputs) for up to 24 hours (read 2026-12-30). The stop reason is checked before the answer is read.
- **Read-only ports.** For K6 the module asks the catalog for the lowest-level category names and recipes to read lines as pasting would, with a context stripped of every write permission.
- **`ai_provider` and `ai_suggestion` wait.** The host's settings name the one provider, its model and its key, as there is no admin screen yet. K6's suggestions live in the open form until the recipe is saved. Each table is added when a feature needs it (K1, K2, K5).
- **AI only reads and suggests.** The ai module reads other modules through their public APIs and stores **suggestions**. It has no way to write to stock, the plan or recipes. When the user accepts a suggestion, the UI makes the ordinary API call to the owning module, exactly as if the user had done it by hand. This is how "never acts without confirmation" is enforced by design rather than by promise.
- **Errors come from the host (K5).** The ai module reads them from `GET /errors` ([J](../j-onboarding-and-hosting/erd.md#host_error)), as codes, parameters and IDs, and asks the owning modules for the current state of what they name: an error may be about something since put right. In a host that keeps no errors, K5 works from the modules' data alone.
- **Providers are adapters.** A local model, a hosted API, or a paid AI service all plug in the same way. This is the natural place for a paid convenience offer without closing any code.

```mermaid
erDiagram
  ai_provider ||--o{ ai_household_settings : "used by"
  identity_household ||..o| ai_household_settings : "opts in"
  identity_household ||..o{ ai_suggestion : "gets"
  identity_person |o..o{ ai_suggestion : "resolved by"
```

## Tables

### ai_provider
Instance-wide, set by the admin.
| Field | Type | Notes |
|---|---|---|
| id | id | |
| name | text | |
| adapter | text | which provider adapter |
| config | json | model name, endpoint; secrets are referenced, not stored here |
| enabled | bool | |

### ai_household_settings
| Field | Type | Notes |
|---|---|---|
| id | int | always 1: the instance's one household has one row |
| enabled | bool | off by default |
| provider_id | id → ai_provider, null | with `ai_provider` |
| created_at, updated_at | timestamp | |

### ai_suggestion
| Field | Type | Notes |
|---|---|---|
| id | id | |
| person_id | ref → identity.person, null | when it's for one person (K1) |
| kind | enum(balance_week, drift, use_up, categorise, shelf_life, food_group, fix_data) | K1, K2, K4; `fix_data` is K5 |
| subject_module | text | the module the suggestion is about |
| subject_id | text, null | e.g. the food or plan day |
| proposal | json | the API call(s) accepting it would make, plus the explanation shown; no calls when a person has to do it by hand (K5) |
| based_on | json, null | K5: the errors it rests on (code, parameters, subjects, count), copied because `host_error` rows go after 30 days |
| status | enum(pending, accepted, dismissed, stale) | `stale` when the subject changed before the user answered |
| resolved_by | ref → identity.person, null | |
| resolved_at | timestamp, null | |

K3 (in-app help) needs no table.

## Events
`ai.settings.changed`, when AI is turned on or off.
