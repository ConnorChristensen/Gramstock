# J. Onboarding, hosting and trust

Part of the [Gramstock product requirements](../../prd.md). Priority: **M** = must have at launch, **L** = later, and [re-checked before building](../../contributing/docs.md#requirements). **For** names the [personas](../../personas/README.md) a requirement serves.

## Who it's for
The [host], who installs, upgrades and backs up the instance, and the [organiser], who sets the household up at first run. Live updates and empty states serve everyone in the household.

## Requirements

### J1. First run
**M** · For: [Organiser]

First run: create household, confirm its language and country (L2, taken from the device), choose expiry caution (C4), invite members, ask "track nutrition?" per person, then a guided first scan and first recipe.

### J2. Helpful empty states
**M** · For: [Organiser], [Member]

Helpful empty states everywhere (no blank screens).

### J3. Easy self-hosting
**M** · For: [Host]

Self-host as one easy install with sensible defaults; upgrades keep data.

### J4. Export, import and backup
**M** · For: [Organiser], [Host]

Export the household's data (open format) and import it back into a new instance; the host backs up the whole instance, logins included.

### J5. Metric only
**M** · For: [Organiser], [Member], [Nutrition tracker]

**Metric only** (g, kg, ml, L), in every country. Formats, languages and regional differences are in [L](../l-languages-and-regions/prd.md).

### J8. Live updates on every screen
**M** · For: [Organiser], [Member]

A change made anywhere in the household (another phone, a cook, a put-away, a day-end snapshot) shows on every open screen within a few seconds, without reloading. A form being edited is never changed under the user: it says the item has changed, and **saving over the newer version is refused** with that reason (reload, then edit again). When the connection drops, the screen says it isn't live and catches up when it's back.

### J7. Brief offline use
**L** (re-check before building) · For: [Organiser], [Member]

Works offline briefly (scan in a basement pantry, syncs when back).

[organiser]: ../../personas/generic/organiser.md
[member]: ../../personas/generic/member.md
[nutrition tracker]: ../../personas/generic/nutrition-tracker.md
[host]: ../../personas/generic/host.md
