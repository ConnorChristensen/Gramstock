# identity/ui

The household's screens (`@gramstock/identity-ui`): cards that a shell puts on its settings page, and the forms for signing in and for one-time links, after the [designs](../../../web/docs/README.md). A shell mounts them inside an `IdentityApiProvider`, whose `auth` sets and ends the session.

| File | What it holds |
|---|---|
| `src/household-card.tsx` | Household settings: the household's name and time zone; only an organiser changes them |
| `src/members-card.tsx` | Household settings: everyone with their mark and role; for an organiser, inviting (A2), adding someone without a login (A5), the links not used yet, and from each person's menu inviting, a new-password link, renaming and removing (which asks first) |
| `src/colour-card.tsx` | Personal settings: "Your colour" (A11) |
| `src/password-card.tsx` | Personal settings: a new password (A1) |
| `src/sign-in-form.tsx`, `src/join-form.tsx` | Signing in; joining or choosing a new password from a link |
| `src/auth-api.ts` | The host's `/auth` routes |
| `src/card.tsx`, `src/fields.tsx` | What the cards and forms share |
| `messages/` | English and Dutch |

The mark itself, an initial on a colour, is `PersonMark` in the shared [`ui/`](../../../ui/README.md), so that other modules' screens can draw it.
