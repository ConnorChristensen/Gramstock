# What works

How far the build is against the [product requirements](prd.md). [user-flows.md](user-flows.md) draws the paths through what is built, and each module's README says in detail what it does.

Gramstock is in its build stage: the requirements and the data model are still refined as the build teaches something. Requirements marked **L** (later) aren't built.

| Area | Built | Main gaps |
|---|---|---|
| **Accounts** | Sign-in, invitations by one-time link, the household and its members | First run beyond the first account (J1) |
| **Foods** | Products and categories, barcodes, shelf lives, product lookup | |
| **Stock** | Scanning in and out (also with a scanner app), packages, dates, expiry list | |
| **Recipes** | Recipes and templates, pasting, import with AI (optional), cook mode with timers | |
| **Week plan** | Meals and portions per person, cooking, leftovers, missing stock | |
| **Nutrition** | Per-person targets, day marks and week totals, automatic portions | |
| **Shopping** | A shared list to add to and tick off | Filling it from the plan and from minimums (G2, G3), putting shopping away into stock (G5) |
| **Running it** | From source, database backups, live updates | HTTPS (J9), export and import (J4), a packaged install (J3), the error log (J11) |

Screens are in English and Dutch. A person can't pick their own language yet: the web app follows the browser's (L2).
