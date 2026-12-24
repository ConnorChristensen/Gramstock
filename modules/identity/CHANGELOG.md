# Changelog: identity

Versions follow semantic versioning; a breaking contract change is a new major version (ERD section 3).

## Unreleased
- Screens: the Members card takes another module's line under each person.
- Contract version 0.1.0: read and change the household, say who is asking, and list, read, add, change and remove the people in it (A2, A5, A11), with events and a generated OpenAPI file.
- The rules and HTTP router for the household and its people, with in-memory and SQLite storage (A2, A5, A11).
- Screens in `ui/`: the Household and Members cards of household settings, and "Your colour" in personal settings (A2, A5, A11).
