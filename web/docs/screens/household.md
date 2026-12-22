# First run, sign-in, members and targets

**Status: Proposed.** Part of the [web docs](../README.md).

**Serves:** A1, A2, A4, A5, I1, I2, J1, J9, L2, C4. **Addresses:** `/setup` (plain HTTP), `/welcome`, `/sign-in`, `/invite/<code>`, and sections of [settings](settings.md). **Modules:** host (setup page), identity, nutrition.

## The setup page (J9)
For the [host] and the first phone. Served over plain HTTP; every other plain HTTP address redirects here. Three steps, one under the other, each with a short line: **1. Download the certificate**, **2. Install it** (separate short steps for Android and iPhone, the phone's own one shown first), **3. Open the secure address**, as a link and a QR code to scan from another device. A household with its own domain or Tailscale never sees it.

## First run (J1)
A sequence of short screens, one question each, with Back and a step count ("2 of 6"), because it happens once and should feel quick (goal 3: first products scanned in under 30 minutes, journey 1):
1. **Your account:** name, email, password (A1).
2. **The household:** its name; language and country taken from the phone, shown to confirm (L2).
3. **Expiry caution:** cautious, typical or relaxed, each with one line on what it does, typical chosen (C4).
4. **Track nutrition?** for you: yes or no, with one line on what it adds; yes asks for targets, filled in from the built-in guideline where it gives a value (I1, I2).
5. **Invite members:** a link to share, or emails; "Add someone without a login" for a child who only eats (A5). Skippable.
6. **First scan:** opens the [scan screen](scan.md) in Scan in, with a line "Scan five things from your fridge". Then **first recipe** and **plan tonight** are offered on Today as a checklist that disappears when done.

Every step after the first can be skipped and done later in settings; nothing asked here exists only here ([principle 1](../principles.md#1-one-place-for-each-job)).

## Joining by invitation (A2)
The invitation link opens a screen naming the household and who invited you, then name, password, language, and "Track nutrition?". No open sign-up exists.

## Sign-in (A1)
Email and password, one button. No magic links or external sign-in ([decision](../../../docs/decisions/product.md#2026-12-21-passwords-only-no-magic-links-no-external-sign-in)).

## Members (settings, household group)
A list of members: name, whether they have a login, whether nutrition is on. Invite, remove, and leave (A2). A member without a login is edited by the organiser.

## Your nutrition (settings, your group)
**Track nutrition** on or off (A4). When on, the targets (I1): kcal, protein, carbs and fat, and the limits for fibre, sugar, saturated fat and salt, each a number with its unit, pre-filled from the built-in guideline where it gives one and marked as such. A line says "Changes apply from today; past days keep their targets." Visible to the household, as the page says (A4).

## Open questions
1. **The first-run order:** is account first right, or household first? The account has to exist before anything can be saved, so the proposal starts with it.
2. **Targets in first run, or later?** Asking for numbers in the first five minutes may stall a new household; the default from the guideline can stand until changed.

[host]: ../../../docs/personas/generic/host.md
