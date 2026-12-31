# Changelog: identity

Versions follow semantic versioning; a breaking contract change is a new major version (ERD section 3).

## Unreleased
- Screens: signing in, joining or choosing a new password from a link, invitations in the Members card, and a password card (A1, A2).
- Contract version 0.2.0: an organiser lists, makes and withdraws one-time links (`/invites`); the shapes of signing in, using a link and changing a password (`auth.ts`), which the host serves; new refusals and the event `identity.invite.changed` (A1, A2).
- Users, password credentials, sessions and links, with their migration, which only adds tables. A password hasher and a wait are now given to `createIdentity`. Removing a person ends their sessions and links (A1, A2).
- Screens: the Members card takes another module's line under each person.
- Contract version 0.1.0: read and change the household, say who is asking, and list, read, add, change and remove the people in it (A2, A5, A11), with events and a generated OpenAPI file.
- The rules and HTTP router for the household and its people, with in-memory and SQLite storage (A2, A5, A11).
- Screens in `ui/`: the Household and Members cards of household settings, and "Your colour" in personal settings (A2, A5, A11).
