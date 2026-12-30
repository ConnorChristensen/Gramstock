# Changelog: shopping

Versions follow semantic versioning; a breaking contract change is a new major version (ERD section 3).

## Unreleased
- Contract version 0.1.0: list, add, change, tick, untick and remove entries, and clear ticked ones (G1, G4, G5), with events and a generated OpenAPI file.
- The rules and HTTP router, with in-memory and SQLite storage.
- Screen in `ui/`: the list, the box that adds to it, and an entry opened to change or remove it (G1, G4, G5).
