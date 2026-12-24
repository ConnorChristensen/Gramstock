# identity/ui

The household's screens (`@gramstock/identity-ui`): cards that a shell puts on its settings page, after the [designs](../../../web/docs/README.md). A shell mounts them inside an `IdentityApiProvider`.

| File | What it holds |
|---|---|
| `src/household-card.tsx` | Household settings: the household's name and time zone; only an organiser changes them |
| `src/members-card.tsx` | Household settings: everyone with their mark and role; for an organiser, adding someone without a login (A5), and renaming and removing (which asks first) from each person's menu |
| `src/colour-card.tsx` | Personal settings: "Your colour" (A11) |
| `src/card.tsx` | What the three share |
| `messages/` | English and Dutch |

The mark itself, an initial on a colour, is `PersonMark` in the shared [`ui/`](../../../ui/README.md), so that other modules' screens can draw it.
