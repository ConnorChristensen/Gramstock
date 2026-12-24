# shared/src/

The code of `@gramstock/shared`. There is no `index.ts`: import from the file that defines what you need, such as `@gramstock/shared/ids` or `@gramstock/shared/amounts/gram`.

`amounts/` holds the units: `shared.ts` has what grams and millilitres share (error codes, the measure, `makeUnit`), and `gram.ts` and `millilitre.ts` build each unit.

`share.ts` shares stock between several demands so that nothing is counted twice, for "cookable now" and a cook's deductions (D7, E8).

`printed-date.ts` reads a date typed from a package in the household's date order, day-month-year or month-day-year (C6).

`product-name.ts` fills in a person's product name pattern (B19), and `format-amount.ts` writes an amount in the reader's locale.

`pseudo-locale.ts` makes the two test languages the screens run in end to end, from the English messages: `en-XA` (accented, 40 % longer) and `en-XB` (forced right to left), and says which locales are written right to left (ERD section 13, rule 8).
