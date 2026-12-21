# stock/ui

The stock screens ([D](../../../docs/features/d-stock/prd.md)), as React components that the web shell mounts (ERD section 10, rule 6). They know nothing about the host's address or how requests are sent: the shell gives them typed query utilities (`StockApiProvider`, `src/api.tsx`) made from the stock and catalog contracts, and the person's language as a prop.

| File | What it holds |
|---|---|
| `src/stock-view.tsx` | **The stock view (D13):** a not-frozen and a frozen section, products with their totals (D4), each package with its amount, sealed or opened mark, date by its date type, overdue/expired badge (C1, D14) and its actions (open, freeze or thaw, used up, binned). Empty, loading and failed states (J2). |
| `src/api.tsx` | The provider and hook that carry the API utilities |
| `src/errors.ts` | A refusal's code as a message. An exhaustive `switch`, so a new code in the contract does not compile until it has one |
| `src/format.ts` | Amounts and dates through `Intl`; g and ml become kg and L from 1000 |
| `src/messages.ts`, `messages/` | The messages (English and Dutch), typed down to their parameters: [decision](../../../docs/decisions/architecture.md) |
| `tests/` | `messages.test.ts` and `format.test.ts` run with `bun test`; `*.vitest.tsx` run with Vitest (`bun run test:web`): the view in a DOM against an in-memory stand-in for the APIs |

It is built from the shared [`ui/`](../../../ui/README.md) components (cards, badges, buttons, alerts) with Tailwind classes, and uses start/end directions only, so right-to-left works.

An action sends a movement ID the component chose (ERD rule 6.8), so sending it twice changes nothing, and refreshes the lists on success. A refusal appears as a message in the person's language.

Not built yet: adding packages and foods from the screen, the food tree, the expiring list as its own screen, and live updates (milestones 4 and 5).
