# A. Accounts and households

Part of the [Gramstock product requirements](../../prd.md). Priority: **M** = must have at launch, **L** = later, and [re-checked before building](../../contributing/docs.md#requirements). **For** names the [personas](../../personas/README.md) a requirement serves.

## Who it's for
The [organiser] creates the household and invites the others; [members][member] join with their own login, or are added without one. Each [nutrition tracker] keeps their own targets.

## Requirements

### A1. Log in with a username and password
**M** · For: [Organiser], [Member]

Log in with a username and a password. The username is what the person signs in with and the name others in the household see; no two people have the same one. An account is created from a one-time link: the first one from a link made by a command on the server, every other from an invitation (A2). There is no other way to sign in, and Gramstock never sends email.

- **A password has at least 8 characters,** and no other rules. After five wrong tries for a name, each further try waits longer, up to a minute. A wrong name and a wrong password get the same answer.
- **A device stays signed in** until 90 days after it was last used, or until the person signs out.
- **A person changes their own password** in settings, giving the current one, which signs out their other devices.
- **A forgotten password** is replaced through a new link that an organiser makes for that person, on which they choose a new one. That signs them out everywhere else. The command on the server makes such a link too, for an organiser with nobody to ask.
- **Renaming someone changes what they sign in with,** and the rename says so.

### A2. The household and its members
**M** · For: [Organiser]

The instance's household is created when the instance is set up; invite members by link, one link per person, on which they choose their own username and password; a member can leave or be removed, which signs them out at once. **A link** works once, for 7 days, and is shown only when it is made; an organiser can withdraw an unused one or make a new one, which ends the old. It can be made for someone already in the household without a login (A5): they keep their name, portions and history. **Joining is only by invitation:** there are no open sign-ups and no sign-up setting. An organiser can change the household's name and time zone in settings; the time zone decides what day it is.

### A3. What the household shares
**M** · For: [Organiser], [Member]

Shared within the household: the food list, stock, recipes, plan, shopping list.

### A4. What each person has
**M** · For: [Nutrition tracker]

Per person: nutrition on/off, targets. **Nutrition is shared among the people who have it on:** someone with nutrition on sees their own figures and those of everyone else in the household who has it on. Someone with it off sees no nutrition at all, for anyone, and nobody sees theirs: a person who never turned it on has nothing to show, and turning it off hides their figures from then on.

### A5. Members without nutrition or a login
**M** · For: [Organiser]

Members can be added without nutrition tracking or a login of their own (e.g. a child who appears in the plan with a gram portion). No two people in the household have the same name, capitals ignored.

### A6. One household per instance
**M** · For: [Host]

One instance holds one household. Another household runs its own instance.

### A11. Each person's colour
**M** · For: [Organiser], [Member]

Each person has a colour, which they choose in their settings. Someone new gets a colour nobody has; someone without a login keeps it, having no settings of their own. It is shown behind their initial wherever the app marks a person, so the others can tell at a glance whose it is.

### A8. Private targets and totals
**L** (re-check before building) · For: [Nutrition tracker]

Option to keep one's targets and totals private within the household.

## One household per instance
An instance holds one household: the people who share one food list, one stock, one shopping list and one week plan. A person belongs to that household only. Someone who wants a second household, such as a second home or a relative they shop for, runs a second instance, or takes part in the other household's instance as a member of it. Nothing in Gramstock links two instances.

Why:
- **Gramstock is made to be self-hosted by one household,** as the author does: one app and one database per household.
- **The cases for several households are rare, and each has a cheaper answer.** Examples: parents with shared custody, someone who also does an elderly parent's shopping, a holiday house shared with siblings. A second instance, or a login in the other household's instance, covers them without the app having to switch between households everywhere.
- **Keeping many households apart is the hardest part of running one instance for many.** Every query, export, backup, admin screen and invitation would need to handle several households, and a mistake would show one household's food, nutrition targets and eating records to another. Nutrition data may count as health data (see [decisions/product.md](../../decisions/product.md)), so that mistake is costly.

Hosting for other households isn't a goal (PRD section 7). Running many households in one instance would be a new decision.

[organiser]: ../../personas/generic/organiser.md
[member]: ../../personas/generic/member.md
[nutrition tracker]: ../../personas/generic/nutrition-tracker.md
[host]: ../../personas/generic/host.md
