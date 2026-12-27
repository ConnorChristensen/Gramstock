# Instructions for agents

Gramstock is a self-hostable household food app (a desktop-first web app now, a phone app later): stock, recipes, the week plan, shopping and per-person nutrition around one shared food list, everything in grams and millilitres. See [README.md](README.md).

## Where the project is
**Build stage, first slice.** The product requirements (`docs/prd.md`, `docs/features/*/prd.md`) and the data model (`docs/erd.md`, `docs/features/*/erd.md`) are agreed enough to build from, and are still refined as the build teaches something. The code is built in milestones, each ending with something the user can try; don't start a milestone or a new package unless the user asks. The docs stay the authority: code that does something they don't describe is a bug or a missing doc change.

**Running the checks:** `bun install`, then `bun run check` (lint and type-check with oxlint on TypeScript 7, module-boundary check, tests). It must pass before every commit. Layout and tools: [ERD sections 10 and 11](docs/erd.md).

## The docs are the project
The docs matter as much as the code. **Someone new should be able to pick up this repo and understand all of it from the docs and the code alone,** without asking the user anything: what Gramstock does, how it's built, and why it is the way it is.

- **Comprehensive, but concise.** Cover every requirement, rule and reason, in as few words as that takes. Cut anything that doesn't help a reader understand or build the thing.
- **Document the current state, not its history.** Write what is true now and why. Don't add notes like "changed X to Y", "updated on 2026-12-20", "previously…" or "as of this edit": git history records what changed and when.
- **Explain how decisions are made and why.** For each choice, the reasoning, the alternatives and what was given up (in `docs/decisions/`, one file per topic), and the principles that would settle the next similar question. A reader should be able to make the next decision the way the user would.
- **Nothing lives only in the conversation.** If the user explains a reason, a preference or a constraint, and it affects the project, it goes in the docs. If you had to ask the user something the docs should have answered, add the answer.

## Before you change anything
1. Follow the contributing rules in [`docs/contributing/`](docs/contributing/README.md). They apply to agents and people alike, and they're the source of truth: don't restate them here.
2. Read the docs that cover the area you're changing: the overview (`docs/prd.md` or `docs/erd.md`), the feature's own `prd.md` and `erd.md`, and the entries in `docs/decisions/` that affect it. Check that your change doesn't contradict an earlier decision. For a screen, also look at its design in [`web/docs/`](web/docs/README.md): build what it shows, and ask before going beyond it or where it disagrees with a PRD.

## Working with the user
- **The user is the product owner.** Propose product decisions, scope changes and module-boundary changes; don't write them in as settled. When they decide, record it in the right file of `docs/decisions/`, with the reason: [who decided isn't one](docs/contributing/docs.md#decisions).
- **Use the user's Grocy and Tandoor pain points as evidence,** as the docs already do, but don't invent new ones.
- **Don't invent data or facts:** no made-up nutrient values, shelf lives, figures, app features or library capabilities. Date and source facts about the outside world; mark what you couldn't confirm as *unverified*.
- When the docs contradict each other, point it out and ask which is right rather than picking one silently.

## Repository notes
- **Back up the database before any destructive change to it:** run `bun run db:backup` first, every time, and go on only if it prints the path of the backup. That covers a script or SQL that updates, deletes or rebuilds rows or tables, and replacing or deleting the file. Never delete a backup unless the user asks. Migrations that the host applies are backed up by themselves ([host/README.md](host/README.md#backups)).
- **Make atomic commits:** one logical change per commit, with everything it needs and nothing unrelated. When a task covers several changes, commit each one separately, not as one batch at the end.
- **Use [Conventional Commits](https://www.conventionalcommits.org/en/v1.0.0/) messages** (`docs(stock): …`, `feat(catalog): …`). Types, scopes and examples are in [`docs/contributing/git.md`](docs/contributing/git.md).
- Commit, push or open pull requests only as `git.md` allows. There is no remote yet.
- Comparisons with Grocy, Tandoor and others are in `docs/comparisons/`; they explain why Gramstock exists, not how to integrate with those apps (compatibility with their APIs is out of scope).
