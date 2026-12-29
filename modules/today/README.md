# today

The Home screen ([H](../../docs/features/h-today/prd.md)): today's date, the meals of the day and what needs attention. It has screens only: no tables, no contract and no API of its own.

It belongs to no module, so a household with catalog and stock but no planner has a Home too ([decision](../../docs/decisions/product.md#2026-12-29-home-belongs-to-no-module-and-works-without-a-planner)). What is on it comes from the installed modules' screens, which the shell puts into its places:

| Place | What goes there | From |
|---|---|---|
| `actions` | the buttons beside the title | recipes, planner |
| `meals` | today's meals and portions (H1); left out without a planner | planner |
| `attention` | the lines under "Needs attention" (H2): each a list item, or nothing | stock, recipes |
| `footer` | the link at the foot of that card | stock |

When no line is there, the card says that nothing needs attention, so a line that is still being read or couldn't be read shows as a list item too.

It asks identity for the household's time zone, so the date is the household's. When that day ends while the screen is open, everything it shows is read again, as no event is sent at midnight.
