# Contributing to the docs

Part of the [contributing rules](README.md).

## What the docs are for
**Someone new should be able to understand the whole project from the docs and the code alone,** with no one to ask: what it does, how it's built, and why.
- **Comprehensive, but concise.** Every requirement, rule and reason, in as few words as that takes.
- **The current state, not its history.** No "changed X to Y", "previously…" or "updated on…" notes: git history records what changed and when. The docs record what is true now and why.
- **How decisions are made, not just what was decided.** Record the reasoning, the alternatives and what was given up, and the principles behind them, so a reader can settle the next similar question the same way.
- **Nothing important lives only in someone's head or a chat.** A reason, preference or constraint that shapes the project goes in the docs.

## Where things go
| What | Where |
|---|---|
| Goals, principles, out of scope, product-wide open questions | [prd.md](../prd.md) |
| Who it's for: the kinds of user, what each needs and doesn't | [personas/](../personas/README.md) |
| A feature's requirements and its open questions | `features/<letter>-<name>/prd.md` |
| Modules, ownership, contracts, rules every module follows, the index of tables | [erd.md](../erd.md) |
| A feature's tables and design notes | `features/<letter>-<name>/erd.md` |
| A decision that involved a tradeoff | the topic's file in [decisions/](../decisions/README.md) |
| How a screen looks and behaves: the designs, navigation, shared principles and patterns | [web/docs/](../../web/docs/README.md) |
| The paths a person takes through the built app, as diagrams | [user-flows.md](../user-flows.md) |
| Existing code Gramstock can use, port or learn from | [reuse.md](../reuse.md) |
| How Gramstock compares with another app | `comparisons/<app>.md`, plus the matrix in [comparisons/README.md](../comparisons/README.md) |
| How to contribute | here, `contributing/` |

Don't repeat a rule in two places. State it once and link to it.

**Keep each doc under about 300 lines.** When one grows past that, split it by topic into a folder with a `README.md` that indexes the parts, as [decisions/](../decisions/README.md) is. Long files are hard to read and review, for people and agents alike.

## Requirements
- **Each requirement is a heading, not a table row:** `### B5. A category's nutrition is a range`, then its priority and personas on the next line, then the requirement in full.
- **Numbers are permanent.** A requirement keeps its ID (B5, E1a) for life, so cross-references keep working. A new requirement between two others gets a letter suffix (B5a); a removed one is deleted, and its number is never reused.
- **Each requirement has a priority:** **M** (must have at launch) or **L** (later).
- **A later requirement is re-checked before building it.** Before implementation of an **L** requirement starts, ask the product owner whether it's still wanted, in the form written. Its line says so: `**L** (re-check before building)`. Then cut it, rewrite it, or make it **M**; it isn't built as written by default.
- **Each requirement names the [personas](../personas/README.md) it is for,** after its priority (`**M** · For: [Organiser], [Member]`), and each feature's `prd.md` says in a short **Who it's for** section how the feature serves them. A requirement no persona needs is a candidate to cut.
- **One requirement, one behaviour,** testable as written. Give an example where the rule is easy to misread.
- **Cross-reference by ID** (see D10, B6), with a link when it's in another feature.
- **Out of scope** goes in PRD section 7, with the reason in [decisions/](../decisions/README.md) if it was a tradeoff.

## Data model
- **Every table belongs to one module** and starts with that module's name (`stock_package`). References to another module are `ref → module.table`, never a foreign key (ERD rule 6.2).
- Use the **logical types** in ERD section 9. No database engine, language or framework in a feature ERD.
- A new table is added to the feature's ERD **and** to the index in ERD section 8.
- Name the requirements a table or field serves.

## Decisions
Add an entry for every choice that had a real alternative, in the file of [decisions/](../decisions/README.md) whose topic fits, newest first within the file. If no file fits, add one and list it in `decisions/README.md`. An entry has this shape:

```markdown
## YYYY-MM-DD: <the decision, as a short statement>
- **Decision:** what was chosen.
- **Alternatives:** what else was considered.
- **Why:** what makes this better than the alternatives.
- **Given up:** what this costs. Every real decision gives something up; if nothing, it isn't a decision.
- **Affects:** requirement IDs, tables, ERD sections; and any earlier decision it supersedes.
```

**A record has to convince on its reasons.** Someone who doubts the choice should be able to read why it is right. Who made it is no evidence of that, so don't write "decided by the user" or name anyone, in the Why or elsewhere. If you don't know the reason, ask for it; don't invent one.

Don't edit an old decision to reverse it. Add a new one that says what it supersedes, and mark the old one's heading with a pointer to the new one.

## Open questions
An unresolved question goes in the **Open questions** section of the doc it belongs to (a feature's own doc if it's about one feature). When it's answered, remove it, update the requirement, and add a decision if there was a tradeoff.

## Facts, sources and numbers
- **Date every fact about the outside world** (another app, a dataset, a library version): "checked 2026-12-19".
- **Link the source.** Mark anything you couldn't confirm as *unverified*.
- **Check a data source's licence** before the docs rely on it.
- Figures from the author's own Grocy and Tandoor data are fine as evidence; say that's where they come from.
- **Comparisons are a decision aid, not a sales page:** say when the other app is the better choice.

## Writing style
Match the existing docs:
- **Plain, short sentences.** Say the thing, then the reason. No marketing words.
- **British English** (millilitres, fibre, organiser) and **metric only**.
- **Absolute dates** in ISO form (2026-12-19), never "yesterday" or "last week".
- **No em dashes.** Use a colon, a comma or a new sentence.
- **Bold** the key phrase of a rule so the page can be skimmed; don't bold whole sentences.
- **Use the glossary words consistently:** *food* (product or category), *product*, *category*, *package*, *household*, *person*, *module*. Don't introduce a synonym.
- Tables for short lists of comparable items (indexes, comparisons); prose for reasoning. Requirements are never a table.
- Each doc starts with what it covers and links to its parent (the PRD or ERD).

## When you change a doc
1. Update every doc the change touches: the feature `prd.md` and `erd.md`, the overview's index, the comparisons matrix if a capability changed, [status.md](../status.md) if something was built, the root README if what a household can do with it changed (in plain words, for people who aren't technical), and [running.md](../running.md) if starting it changed.
2. If a screen, a panel, a question or a way into one was added, removed or rerouted, update its diagram in [user-flows.md](../user-flows.md) in the same commit. The diagrams are how developers spot a flow that has become too complicated, which only works while they match the app.
3. Fix links that the change breaks.
4. Add a decision if there was a tradeoff.
5. Commit with a message that names the requirement IDs (see [git.md](git.md)).
