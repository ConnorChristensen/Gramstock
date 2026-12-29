# Decisions: Licence, money and reuse of existing code

How Gramstock is licensed and paid for, and what existing code it may build on. Part of the [decisions log](README.md). Newest first.

---

## 2026-12-20: Build from scratch on libraries; port Grocy's stock rules and openplate's USDA build
*USDA's part is superseded: [the local database](nutrition-and-planning.md#2026-12-29-usda-search-uses-a-local-database-of-foundation-foods).*
- **Decision:** the application and its architecture are written from scratch. They build on libraries (oRPC, Zod, Drizzle and the candidates in [reuse.md](../reuse.md#libraries)) and port two pieces of logic: Grocy's stock rules (`services/StockService.php`) for C and D, and openplate's USDA FoodData Central build script (`build-fdc-dataset.ts`) for the generic-food data. No existing app is forked, and no starter template is used as the base.
- **Alternatives:** fork an MIT-licensed food app (Grocy, openplate, garde-manger, EverShelf, PantryButler); start from a generated monorepo template (Better-T-Stack); write everything, including the stock rules and data build, without porting.
- **Why:** no candidate matches the architecture (modules that meet only at contracts, a storage port per module, separable module folders: ERD sections 2, 3, 10) or the domain (grams everywhere, packages as facts, finished weights), so adapting one means rewriting most of it and removing behaviour Gramstock rules out (storage locations, units per product, guessed values). The two ported pieces are self-contained, already handle the edge cases Gramstock cares about (per-package stock and undo; nutrient IDs that differ between USDA datasets, missing values never 0), and are MIT. A template is laid out by app, not by module.
- **Given up:** the time a fork would save on screens, sign-in and plumbing that exists elsewhere; Grocy's rules must be translated from PHP and re-tested, and openplate's carbohydrate-basis guessing is left behind because it conflicts with L11.
- **Affects:** [reuse.md](../reuse.md), C, D, B (food data sources), ERD sections 10 and 11.

## 2026-12-20: Reuse code under MIT-compatible licences; ported logic keeps its notice
- **Decision:** Gramstock may use and copy code under any licence compatible with MIT (MIT, BSD, ISC, Apache-2.0, 0BSD, CC0, public domain), and may port logic from such projects into TypeScript, for example from Grocy's PHP. Ported or copied code keeps its original copyright and licence notice in the receiving module's `LICENSE` file; Apache-2.0 code also carries its `NOTICE` text. Code under AGPL, GPL, non-commercial or Commons Clause licences is not copied or ported; its ideas and data models may be, credited in the docs. What has been checked is in [reuse.md](../reuse.md).
- **Alternatives:** MIT-licensed code only; write everything from scratch.
- **Why:** these licences put no condition on Gramstock's MIT release beyond keeping notices, and porting logic that has been tested by real households (Grocy's stock rules) saves work and bugs. Ideas aren't covered by copyright, so learning from AGPL projects is fine as long as no code is copied.
- **Given up:** module `LICENSE` files collect third-party notices that must be kept up to date; Apache-2.0 adds a `NOTICE` obligation; contributors must check where a snippet came from before pasting it.
- **Affects:** [contributing/code.md](../contributing/code.md#dependencies), [reuse.md](../reuse.md), every module's `LICENSE`.

## 2026-12-19: Open source; money only from convenience
- **Decision:** all code is open source (MIT). If Gramstock makes money, it does so by selling convenience, such as hosting and AI integration, never by charging for access to code.
- **Alternatives:** open core (some features paid); a paid licence for commercial hosts.
- **Why:** not recorded.
- **Given up:** with MIT, anyone can sell hosting of Gramstock too, so a paid offer has to win on convenience and trust.
- **Affects:** J, K; the ai module's provider adapters are where a paid AI service plugs in.

## 2026-12-19: MIT licence
- **Decision:** release under the MIT licence.
- **Alternative:** AGPL, which would make hosts who change the code share their changes (Mealie uses AGPL, Tandoor AGPL with the Commons Clause; Grocy uses MIT).
- **Why:** not recorded.
- **Given up:** a hosting provider can modify Gramstock and keep those changes private.
- **Affects:** hosting (J), the provider use case in section 2.
