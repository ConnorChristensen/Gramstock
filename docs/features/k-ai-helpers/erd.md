# K. AI helpers: data model

Part of the [Gramstock ERD](../../erd.md). Requirements: [prd.md](prd.md). Module: **ai**. Built so far: `ai_household_settings`, the provider port, Anthropic's adapter and importing a recipe from a link or a text, with its screens (K7). Not built: finishing the Convert page (E9c), which is what verifies a recipe.

## Design notes
- **What a provider gets is fixed by its port.** Each helper adds its own operation to `AiProvider`, whose input is all an adapter can send. The module checks every answer before using it.
- **The first adapter is Anthropic's** (`modules/ai/adapters/anthropic`): the Messages API with structured output. A household's words go in the message, never in the schema, which Anthropic [caches apart](https://platform.claude.com/docs/en/build-with-claude/structured-outputs) for up to 24 hours (read 2026-12-30). The stop reason is checked before the answer is read.
- **A link is opened by Anthropic's [web fetch tool](https://platform.claude.com/docs/en/agents-and-tools/tool-use/web-fetch-tool)** (read 2026-12-30): one fetch, only of the address in the message, at most 50 000 tokens of the page, so a page with hundreds of comments doesn't cost without end. A page that can't be opened comes back inside a successful answer, so the tool's result is checked, and an answer about a page never fetched isn't used. Whether what is fetched of a recipe page always holds its whole ingredient list is *unverified*.
- **Importing a recipe (K7) stores nothing here.** The module reads the categories through a read-only port on the catalog and looks a new category's name up among all foods by having recipes read it as a pasted line (E9a), both with a context stripped of every write permission, and returns a filled-in recipe. The form saves it through recipes, which holds the originals and `unverified` ([E](../e-recipes-and-nutrition/erd.md#recipes_recipe)).
- **`ai_provider` and `ai_suggestion` wait.** The host's settings name the one provider, its model and its key, as there is no admin screen yet. Each table is added when a feature needs it (K1, K2, K5).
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
