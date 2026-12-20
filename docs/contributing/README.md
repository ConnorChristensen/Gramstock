# Contributing to Gramstock

These rules apply to everyone who changes this repository, **people and AI agents alike**. There is no separate, looser rulebook for either. If a rule here is wrong, change the rule in a commit of its own; don't work around it.

The [PRD](../prd.md), the [ERD](../erd.md) and the [decisions](../decisions/README.md) are still being iterated while the first code is built, so a change to either may need both. The code rules below apply to all code. Run `bun install` and then `bun run check` (lint and type-check, module boundaries, tests) before every commit.

| File | What it covers |
|---|---|
| [docs.md](docs.md) | Changing the PRD, the ERD, feature docs, decisions and comparisons; how the docs are written |
| [code.md](code.md) | Rules for code, from the first line: modules, contracts, types, imports and exports, languages and regions, tests, dependencies |
| [git.md](git.md) | Commits, branches and pull requests |

## The rules that matter most
1. **The docs come first.** A change to what Gramstock does starts in the PRD (`features/<section>/prd.md`); a change to how it's built starts in the ERD. Code that does something the docs don't describe is a bug in the code or a missing doc change, never a quiet extension.
2. **Every tradeoff goes in the [decisions log](../decisions/README.md)**, with the alternatives and what was given up. Git history says what changed; the decisions log says why.
3. **The product owner decides product questions.** Anything that changes what a user sees or does, the scope, or the module boundaries is proposed and agreed before it's written as settled. Until then it's an open question in the relevant doc.
4. **Don't invent data.** No made-up products, nutrient values, shelf lives, densities, facts about other apps or numbers in examples presented as real. Every figure has a source, and anything unconfirmed is marked *unverified*.
5. **Strict and loud** applies to contributors as well as to the app: when the docs contradict each other or a rule doesn't fit, stop and raise it, don't guess.
6. **Keep it small.** One maintainer runs this. Prefer fewer features, fewer settings, fewer dependencies and fewer moving parts. It's easier to add than to take away.
7. **Commits are atomic and conventional.** One logical change per commit, with everything it needs and nothing unrelated, and a [Conventional Commits](https://www.conventionalcommits.org/en/v1.0.0/) message (`feat(catalog): …`, `docs(stock): …`). Details in [git.md](git.md).

## For AI agents
Agents follow everything above and in the linked files. In addition:
- Read the docs that cover the area you're changing before you change it, and say which requirement numbers your change touches.
- Ask before making a product decision, starting a new phase of work (such as writing the first code), or doing anything hard to reverse (deleting docs, rewriting history, publishing).
- Don't present a guess as a fact. When you couldn't check something (a library version, an API, a licence), say so in the doc and in your summary.
- Report what you actually did, including what you skipped or couldn't verify.
