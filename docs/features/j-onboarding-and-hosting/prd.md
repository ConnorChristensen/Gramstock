# J. Onboarding, hosting and trust

Part of the [Gramstock product requirements](../../prd.md). Priority: **M** = must have at launch, **L** = later, and [re-checked before building](../../contributing/docs.md#requirements). **For** names the [personas](../../personas/README.md) a requirement serves.

## Who it's for
The [host], who installs, upgrades and backs up the instance, and the [organiser], who sets the household up at first run. Live updates and empty states serve everyone in the household.

## Requirements

### J1. First run
**M** · For: [Organiser]

First run, opened from the link that the server's command makes (A1): choose a username and password, create household, confirm its language and country (L2, taken from the device), invite members, ask "track nutrition?" per person, show the notice about food dates (C11), then a guided first scan and first recipe.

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

**Metric only** (g, kg, ml, L), in every country. A pasted recipe in imperial units is incomplete until it is converted, and its steps keep °F and inches as written (E9a). One imported with AI is converted at once and keeps its original beside it (K7). Formats, languages and regional differences are in [L](../l-languages-and-regions/prd.md).

### J8. Live updates on every screen
**M** · For: [Organiser], [Member]

A change made anywhere in the household (another phone, a cook, a put-away, a day-end snapshot) shows on every open screen within a few seconds, without reloading. A form being edited is never changed under the user: it says the item has changed, and **saving over the newer version is refused** with that reason (reload, then edit again). When the connection drops, the screen says it isn't live and catches up when it's back.

### J9. Phones connect over HTTPS
**M** · For: [Host], [Organiser], [Member]

Phones use Gramstock over HTTPS, which the camera (D1) needs. The default install provides a local certificate and a **setup page** over plain HTTP: download the certificate, scan a QR code for the secure address, follow short steps for Android or iPhone. Every other plain HTTP address redirects to it. A screen that needs the camera on an address that isn't secure says why the camera can't start, links to the setup page, and still accepts a typed barcode. A household with its own domain or Tailscale skips the setup page ([decision](../../decisions/product.md#2026-12-22-phones-reach-gramstock-over-https-with-a-local-certificate-by-default)).

### J10. A phone app that connects without a certificate step
**L** (re-check before building) · For: [Organiser], [Member]

A native phone app connects to the household's server **without the person installing a certificate or changing a phone setting**, and does on the phone what the web app does. Needed because even the one-time certificate step of J9 is too much for households without technical knowledge ([decision](../../decisions/product.md#2026-12-22-a-native-phone-app-will-be-needed-eventually)).

### J11. Every error is kept for 30 days
**M** · For: [Organiser], [Host]

Gramstock saves **every error in its database** for 30 days: an action it refused, a bug, a failed lookup in a food database, a background job that failed, and a screen that broke. Each says what was being done, why it failed and which foods, packages or recipes it was about, so a cause can be found after the message has left the screen. **An identical error is saved once, with the number of times it occurred:** that the same scan was refused five times is what shows that something is mislabelled, not when each refusal was. It is deleted 30 days after it last occurred. Passwords and other secrets are never saved. Saving an error never changes what the person sees. No screen lists the errors for now. They stay on the household's server; the AI helper that reads them is K5.

### J7. Brief offline use
**L** (re-check before building) · For: [Organiser], [Member]

Works offline briefly (scan in a basement pantry, syncs when back).

## Open questions
1. **When are two errors the same (J11)?** Proposed: everything but the count, the version and the last time matches. Errors that differ only in an amount are then counted apart, which may split one issue over several rows.

[organiser]: ../../personas/generic/organiser.md
[member]: ../../personas/generic/member.md
[nutrition tracker]: ../../personas/generic/nutrition-tracker.md
[host]: ../../personas/generic/host.md
