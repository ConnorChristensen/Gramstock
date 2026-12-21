# A. Accounts and households

Part of the [Gramstock product requirements](../../prd.md). Priority: **M** = must have at launch, **L** = later.

| # | Requirement | P |
|---|---|---|
| A1 | Sign up and log in (email + password, or a magic link) | M |
| A2 | The instance's household is created when the instance is set up; invite members by link or email; a member can leave or be removed | M |
| A3 | Shared within the household: the food list, stock, recipes, plan, shopping list | M |
| A4 | Per person: nutrition on/off, targets. **Visible to every household member by default** | M |
| A5 | Members can be added without nutrition tracking or a login of their own (e.g. a child who appears in the plan with a gram portion) | M |
| A6 | One instance holds one household. Another household runs its own instance | M |
| A7 | Instance admin: sign-ups open, invite-only or closed | M |
| A8 | Option to keep one's targets and totals private within the household | L |
| A10 | Sign in with an external provider (Google, OIDC) | L |

## One household per instance
An instance holds one household: the people who share one food list, one stock, one shopping list and one week plan. A person belongs to that household only. Someone who wants a second household, such as a second home or a relative they shop for, runs a second instance, or takes part in the other household's instance as a member of it. Nothing in Gramstock links two instances.

Why:
- **Gramstock is made to be hosted for one household.** The author's own use, a self-hoster and someone who pays a provider to set it up all have the same shape: one app and one database per household. A provider runs one instance for each customer household.
- **The cases for several households are rare, and each has a cheaper answer.** Examples: parents with shared custody, someone who also does an elderly parent's shopping, a holiday house shared with siblings. A second instance, or a login in the other household's instance, covers them without the app having to switch between households everywhere.
- **Keeping many households apart is the hardest part of running one instance for many.** Every query, export, backup, admin screen and invitation would need to handle several households, and a mistake would show one household's food, nutrition targets and eating records to another. Nutrition data may count as health data (see [decisions/product.md](../../decisions/product.md)), so that mistake is costly.
- **It's easy to add later only if the data model allows it,** so every stored row still carries its household's ID (ERD rule 6.4). That is not a feature: it's what keeps the option open without migrating data.

If Gramstock is later offered as a hosted service, it runs one instance per household. Running many households in one instance would be a new decision.
