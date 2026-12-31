# J. Onboarding, hosting and trust: data model

Part of the [Gramstock ERD](../../erd.md). Requirements: [prd.md](prd.md). Module: the **host**, plus every module's export contract.

## Design notes
- **Only host tables** (below). Instance settings are the host's environment variables; household settings are in each module. First run (J1) is a UI flow that writes through the module APIs.
- **The host keeps a module registry** it reports to the UI: which modules are installed, at which contract versions. The UI shows only features whose modules are there (J2's empty states included).
- **Each module migrates its own schema** and records its version, so modules upgrade independently and a self-hoster's upgrade keeps data (J3).
- **Live updates (J8)** are a host stream built on the modules' event tables; see the [overview](../../erd.md#live-updates-to-the-ui-j8). They need no table: the UI keeps its own last event ID, and stale saves are refused by each module comparing `updated_at` ([rule 6.12](../../erd.md#6-rules-every-module-follows)).

## Host tables
The host owns five small tables. How events, request context and workflows work is in the [overview](../../erd.md#12-running-across-processes-events-request-context-workflows).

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
One row per run of a multi-module workflow ([overview, section 12](../../erd.md#workflows-repeat-safe-steps-retried-forward)).
| Field | Type | Notes |
|---|---|---|
| id | id | |
| kind | enum(cook, undo_cook, eat, undo_eat, add_bowl, remove_bowl, log_meal, put_away, change_measure, purge_household, day_end_snapshot, correct_day) | |
| subject_id | text | the cook, household or date the run is about; unique with `kind` |
| input | json | what was asked and by whom: all a retry after a restart has to go on ([decision](../../decisions/architecture.md#2026-12-24-a-workflow-run-keeps-what-was-asked)) |
| steps_done | json | names of the steps finished |
| status | enum(running, done) | runs are retried forward until `done` |
| attempts | int | |
| last_error | text, null | shown to the admin when a run keeps failing |
| next_attempt_at | timestamp, null | retries back off |
| created_at, updated_at | timestamp | |

### host_error
Every error of the last 30 days (J11). One row per identical error, with a count: a repeat raises `count` and adds no row, so a bug in a loop can't fill the table.
| Field | Type | Notes |
|---|---|---|
| id | id | |
| count | int | how many times it occurred |
| last_occurred_at | timestamp | only to know when to delete: 30 days after the last occurrence, at start and once a day, with the events |
| kind | enum(refusal, bug, source, workflow, screen) | a module or the host said no; an unexpected failure in the host or a module; a data source failed (Open Food Facts); a workflow step or other background job failed; the web app failed in the browser |
| origin | text | the module, source or `web` it came from: `stock`, `open-food-facts`, … |
| operation | text | what was being done, by its name in the code: `scanOut`, a workflow step, a screen's address pattern (`/recipes/<id>`) |
| code | text, null | the error's code (`no_package_to_remove`); null for a bug |
| params | json, null | the code's typed parameters, as in the contract |
| subjects | json | the IDs the request named, by field: `{ "product_id": … }`; leads from the error to the rows to put right |
| detail | text, null | message and stack trace, for `bug` and `screen` |
| app_version | text | the version it last occurred in; tells an error of an old version from a current one |

- **The host saves them, in one place.** Every request, workflow and source lookup passes through it, so a module needs no code for this and can't forget. A module used without Gramstock's host returns its errors to whatever host it runs in.
- **Identical** means the same `kind`, `origin`, `operation`, `code`, `params`, `subjects` and `detail`. Who was doing it isn't saved: the issue is in the data, whoever runs into it.
- **What counts:** an error that reached a person or a client, or that stopped a background job. One that code catches and handles as part of normal work (a check that a food exists) doesn't, nor does what a form points out before anything is sent.
- **Saved apart from the failed change,** after its transaction has rolled back, or the rollback would remove the error too. If saving fails, the error goes to the server's log and the response stays as it was. An error before the database is open (a wrong setting) is only in the server's log.
- **The browser sends its own** with `POST /errors`: a screen that broke, or a request that never reached the host, sent once the host answers again if the page is still open. Refusals and bugs the host answered with aren't sent again: it has them.
- **No secrets, no whole requests.** Only the parameters and IDs above are saved, never a request body. A failed sign-in is saved without the username or password typed.
- **Read with `GET /errors`,** which needs its own read permission and leaves out `detail`, since a stack trace can contain anything. The shapes are in `shared/`, as the scanner's are.
- **No event is published:** an error changes nothing in the household's data.
- **Not in the household export** (below); a full backup includes them.
- `host_workflow_run.last_error` stays: it is the current state of a run, while failed attempts are counted here.

### host_scanner_key
The key in the household's scanner address (D17). One row, replaced when a new address is made.
| Field | Type | Notes |
|---|---|---|
| id | id | |
| key_hash | text | the key itself is shown once and not kept |
| created_at | timestamp | |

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
catalog.json       foods, products, memberships, barcodes, external refs, household settings, inheritance choices
stock.json         packages, movements, shortfalls, keep-stocked, shelf lives
recipes.json       recipes, ingredients, steps, tags, containers, cooks
nutrition.json     food values, person settings, targets, snapshots
planner.json       slots, entries, portions, person settings
shopping.json      entries
ai.json            household settings, suggestions (later)
```

- Every module defines its own file's JSON schema in its `contract/` folder.
- IDs are kept as they are (UUIDs are unique everywhere), so references between files still resolve after import.
- Import into a new household checks each file's contract version and refuses one it can't read. A module that isn't installed on the target instance has its file skipped with a warning.
- Built-in reference data (guideline, nutrients) isn't exported; rows refer to it by ID or code, and version.
- A full backup (J4), users and credentials included, is the storage adapter's job (a SQLite file copy, a Postgres dump).

## Later
- **J7 offline:** UUIDv7 IDs let the phone create packages and movements offline. Sync needs each module's API to accept writes with client IDs and to be safe to repeat (idempotent). No extra tables expected; to be confirmed when designed.
