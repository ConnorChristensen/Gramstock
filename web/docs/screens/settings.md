# Settings

**Status: Built** (date order only), **not reviewed**; the rest is **Proposed**. Part of the [web docs](../README.md).

**Serves:** C4, C6, B8a, L2–L5, A4, I1, F1 (meal slots). **Address:** `/settings`. **Modules:** each installed module adds its own section; the shell only lays them out.

## Principle
Few settings, good defaults, each saying in one line what it changes (product principle "small and calm"). A setting is added only when a requirement names it; nothing is configurable just in case.

## Built
**Date typed from a package:** day, month, year (DDMMYY) or month, day, year (MMDDYY), with an example of each and a note that a month and year alone are always typed month first. Save; "Saved."; and, if someone changed it meanwhile, a notice with Reload (J8). Stock's household setting.

## Proposed layout
One page with two groups, so a person never wonders whose setting it is:

**For the household** (the organiser changes them; everyone sees them):
| Setting | Requirement | Module |
|---|---|---|
| Expiry caution: cautious, typical, relaxed | C4 | stock |
| Date typed from a package | C6 | stock |
| Assumed density margin, with the range it gives ("0.85–1.15 g/ml") | B8a | catalog |
| Meal slots (breakfast, lunch, dinner, snack by default) | F1 | planner |
| Country (formats, week start, date-label wording) | L2, L4, L9 | identity |
| Members and invitations | A2 | identity, see [household.md](household.md) |

**For you:**
| Setting | Requirement | Module |
|---|---|---|
| Language | L2 | identity |
| Track nutrition, and your targets | A4, I1 | nutrition, see [household.md](household.md) |
| Energy in kcal or kJ | L5 | nutrition |
| Password, sign out | A1 | identity |

Each group shows only the installed modules' sections. Each section saves on its own (a small form), since they belong to different modules and are changed one at a time; this is the one exception to one save per screen, and it is stated on the page by a Save button in each section.

## Gaps between this doc and the code
- The page has "Back to stock", which the navigation already gives.

## Open questions
1. **One page or a list of sections** that each open on their own? One page is simpler while there are fewer than about ten settings.
