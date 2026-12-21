# Personas

The kinds of people who use Gramstock, what each needs from it and what each doesn't, in two folders: [`generic/`](generic/) holds the general personas that requirements name, and [`named/`](named/) holds named people who show how those combine in real households. Part of the [product requirements](../prd.md). Every requirement in [`features/`](../features/) names the personas it is for, so a reader can see who would miss it if it were cut.

| Persona | In one line | Uses it on |
|---|---|---|
| [Organiser](generic/organiser.md) | Sets up the household, keeps the food list, plans the week and does most of the shopping | Phone, sometimes a laptop |
| [Member](generic/member.md) | Lives in the household: scans food in and out, checks what's for dinner and how much to take | Phone |
| [Nutrition tracker](generic/nutrition-tracker.md) | Anyone in the household with calorie or macro goals, who wants their own portions and totals | Phone |
| [Host](generic/host.md) | Installs and runs the instance for one household, keeps it updated and backed up | Server |

## Named personas
Five people who show how the general personas combine in real households. Each is made only of needs the docs already describe; the names are for the journeys and examples, while requirements name the general personas. Everyone is referred to as "they".

| Person | Builds on | In one line |
|---|---|---|
| [Alex](named/alex.md) | Host, Organiser, Nutrition tracker | Self-hosts, plans the week and tracks their own targets, happy with ranges; the shape of the author's household |
| [Sam](named/sam.md) | Member, Nutrition tracker | Lives with Alex, eats what Alex plans, and makes recipes exact to get one value |
| [Robin](named/robin.md) | Member | The partner who says no to nutrition and uses the app for seconds at a time |
| [Jamie](named/jamie.md) | Organiser | Runs an everyday family household: less waste, no calories, a child without a login |
| [Kim](named/kim.md) | Host, Member | Runs a second instance for an elderly parent's household and does their shopping |

## How the personas fit together
- **One household, one instance.** Every persona acts within one household's instance at a time ([A6](../features/a-accounts-and-households/prd.md)). Someone in two households, like [Kim](named/kim.md), has a separate login in each instance; no persona looks after several households from one place.
- **A person can be several personas.** In a typical self-hosting household one person is the host, the organiser and a nutrition tracker at once; their partner is a member, and may also be a nutrition tracker.
- **Nutrition tracker is a role on top of another.** The organiser or a member turns nutrition on for themselves ([A4](../features/a-accounts-and-households/prd.md)). Households where nobody does are **everyday households**: they never see a calorie and lose nothing.
- **Any country, any language.** Every persona can live anywhere and read Gramstock in their own language ([L](../features/l-languages-and-regions/prd.md)). This is a trait of all of them, not a persona of its own.
- **Not personas:** people who appear in the plan without using the app, such as a young child given a gram portion ([A5](../features/a-accounts-and-households/prd.md)), and people who contribute to Gramstock itself, such as translators ([L14](../features/l-languages-and-regions/prd.md)).

## Using the personas
- **A requirement serves at least one persona.** If no persona needs it, it is a candidate to cut. This is how "keep it small" ([contributing](../contributing/README.md)) is applied to scope.
- **A persona's needs come from evidence:** the author's own household and its Grocy and Tandoor pain points, and the problem in [PRD section 1](../prd.md#1-problem). Don't add a need or a pain point no one has shown.
- **A new persona is a product decision.** Propose it to the product owner before adding it, with the requirements that would serve it.
