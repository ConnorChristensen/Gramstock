# Commits, branches and pull requests

Part of the [contributing rules](README.md).

## Commits
- **Atomic: one logical change per commit.** Everything the change needs goes in together (a decision, the requirements it changes and the tables it affects), and nothing else does: an unrelated fix, rename or reformat is its own commit. Each commit can be understood, reviewed and reverted on its own.
- **The repository works after every commit:** docs have no broken links; code builds and its tests pass.
- **Messages follow [Conventional Commits](https://www.conventionalcommits.org/en/v1.0.0/):** `<type>(<optional scope>): <summary>`, with the summary in the imperative and lower case, and no full stop. Then a blank line and, where useful, why. Name the requirement IDs it touches (B9, D4).
  - **Types:** `feat` (new behaviour), `fix` (a bug), `docs` (documentation only), `refactor` (no behaviour change), `test`, `build` (dependencies, packaging), `ci`, `chore` (anything else, such as `.gitignore`).
  - **Scope** is the module or area, when it helps: `docs(stock): add sealed-package minimum to keep-stocked (B9)`, `feat(catalog): refuse membership loops (B2)`.
  - **A breaking change** to a contract adds `!` after the type or scope (`feat(stock)!: …`) and a `BREAKING CHANGE:` footer saying what breaks.
- **Never commit** secrets, `.env` files, databases, real household data or generated build output (except the generated contract files that CI checks).
- An AI agent marks its commits with a `Co-Authored-By:` line for the model it runs on.

## Branches and pull requests
- `main` is always in a good state. Work on a branch and merge through a pull request.
- **A pull request says what changed and why,** lists the requirement IDs and any new entries in decisions.md, and says what was checked (and what wasn't).
- **A product decision needs the product owner's approval** before it merges, whoever wrote it.
- Keep pull requests small enough to review in one sitting. Split a large change into steps that each leave `main` working.
- **Don't rewrite shared history:** no force-pushes to `main`, no rebasing a branch someone else is working on.

## AI agents
- Commit only when asked to, or when the task clearly includes it. Push, open pull requests or merge only when asked.
- Never merge your own pull request.
