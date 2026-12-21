# Host

Part of the [personas](../README.md).

**Who:** the person who installs Gramstock on a server and keeps it running for one household. Usually a self-hoster running it for their own household, as the author does; it can also be someone who sets up an instance for a household that can't, such as a friend or a paid provider. Either way it is one instance for one household ([A6](../../features/a-accounts-and-households/prd.md)); a second household gets a second instance.

**Uses it on:** a server, and the admin settings in the app.

## What they need
- **One easy install** with sensible defaults, opened in under 10 minutes (goal 8, [J3](../../features/j-onboarding-and-hosting/prd.md)).
- **Upgrades that keep the data** ([J3](../../features/j-onboarding-and-hosting/prd.md)).
- **Backups and an export in an open format**, so the household's data is never locked in ([J4](../../features/j-onboarding-and-hosting/prd.md)).
- **Only invited people get in:** there are no open sign-ups to manage ([A2](../../features/a-accounts-and-households/prd.md)).
- **Few moving parts.** Today the author glues Grocy, Tandoor and a custom service together, and keeping the mapping and sync working is ongoing work ([PRD section 1](../../prd.md#1-problem)).

## What they don't need
- To run many households in one instance, or switch between them ([decision](../../decisions/product.md)).
- Billing or payments ([PRD section 7](../../prd.md#7-out-of-scope-for-now)).

## Appears in
Not in the PRD journeys, which start once the instance is running.
