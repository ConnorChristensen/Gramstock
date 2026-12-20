# checks/

Tests of the repository's own checks rather than of the app. A check that can't fail proves nothing, so each check that guards a rule has a test that shows it failing on purpose. Run everything with `bun run check` from the repository root.
