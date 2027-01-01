# nutrition src

The rules: `nutrition.ts` puts the operations together, `settings.ts` (on or off, the energy unit) `food-values.ts` (a food's values), `food-nutrition.ts` (any food's figures), `auto-portions.ts` (the portions that balance a day) and `gaps.ts` (which products lack values) hold them; `calc/` holds the calculations as pure functions (no ports, storage or clock), `bounds.ts` among them for what a missing value could be, and `tree.ts` reads what they need; `router.ts` (the HTTP API), `events.ts` and `support.ts`.
