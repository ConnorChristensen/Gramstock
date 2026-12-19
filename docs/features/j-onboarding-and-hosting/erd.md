# J. Onboarding, hosting and trust: data model

Part of the [Gramstock ERD](../../erd.md). Requirements: [prd.md](prd.md). Module: the **host**, plus every module's export contract.

## Design notes
- **Only host tables** (below). Instance settings (sign-ups) are in identity ([A](../a-accounts-and-households/erd.md)); household settings are in each module. First run (J1) is a UI flow that writes through the module APIs.
- **The host keeps a module registry** it reports to the UI: which modules are installed, at which contract versions. The UI shows only features whose modules are there (J2's empty states included).
- **Each module migrates its own schema** and records its version, so modules upgrade independently and a self-hoster's upgrade keeps data (J3).
- **Live updates (J8)** are a host stream built on the modules' event tables; see the [overview](../../erd.md#live-updates-to-the-ui-j8). They need no table: the UI keeps its own last event ID, and stale saves are refused by each module comparing `updated_at` ([rule 6.13](../../erd.md#6-rules-every-module-follows)).

## Host tables
The host owns three small tables. How events, request context and workflows work is in the [overview](../../erd.md#12-running-across-processes-events-request-context-workflows).

### host_module
The module registry.
| Field | Type | Notes |
|---|---|---|
| module | text | primary key: `catalog`, `stock`, … |
| contract_version | text | semantic version of its API and events |
| schema_version | int | latest migration applied |
| base_url | text, null | where the module runs when it isn't in the host's process |
| installed_at | timestamp | |

### host_workflow_run
One row per run of a multi-module workflow (cook, undo cook, put shopping away, purge household, day-end snapshot).
| Field | Type | Notes |
|---|---|---|
| id | id | |
| household_id | ref → identity.household | |
| kind | enum(cook, undo_cook, put_away, change_measure, purge_household, day_end_snapshot) | |
| subject_id | text | the cook, household or date the run is about; unique with `kind` |
| steps_done | json | names of the steps finished |
| status | enum(running, done) | runs are retried forward until `done` |
| attempts | int | |
| last_error | text, null | shown to the admin when a run keeps failing |
| next_attempt_at | timestamp, null | retries back off |

### host_signing_key
Keys for signing request-context tokens.
| Field | Type | Notes |
|---|---|---|
| id | text | key ID, put in each token's header |
| algorithm | enum(EdDSA) | the only one accepted |
| public_key | text | published for modules to verify tokens |
| private_key_ref | text | where the private key is kept (a file or secret store), never the key itself |
| created_at | timestamp | |
| retired_at | timestamp, null | still published until every token signed with it has expired |

## Household export (J4)
A single file (zip) containing:

```
manifest.json      household name, time zone, locale, country, exported_at, and per module: name, contract_version
identity.json      people (not users or credentials)
catalog.json       foods, products, memberships, barcodes, portions, external refs, household settings, inheritance choices
stock.json         packages, movements, shortfalls, keep-stocked, shelf-life settings, caution
recipes.json       recipes, ingredients, steps, tags, containers, cooks
nutrition.json     food values, person settings, targets, food-group tags, snapshots
planner.json       slots, entries, portions, person settings
shopping.json      entries
ai.json            household settings, suggestions (later)
```

- Every module defines its own file's JSON schema in its `contract/` folder.
- IDs are kept as they are (UUIDs are unique everywhere), so references between files still resolve after import.
- Import into a new household checks each file's contract version and refuses one it can't read. A module that isn't installed on the target instance has its file skipped with a warning.
- Built-in reference data (shelf-life table, guideline, nutrients) isn't exported; rows refer to it by ID and version.
- Full-instance backup (J4) is the storage adapter's job (a SQLite file copy, a Postgres dump).

## Later
- **J7 offline:** UUIDv7 IDs let the phone create packages and movements offline. Sync needs each module's API to accept writes with client IDs and to be safe to repeat (idempotent). No extra tables expected; to be confirmed when designed.
