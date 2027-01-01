# Changelog: ai

Versions follow semantic versioning; a breaking contract change is a new major version (ERD section 3).

## Unreleased
- Anthropic’s provider is told to leave the amounts of ingredients out of a step’s text, as only the ingredients are scaled (K7).
- Contract version 0.3.0, breaking: `importRecipe` takes a `text` or a `url`, and the provider’s `readRecipe` a `link` too, which the provider opens itself; new refusal `ai_page_unreadable` and provider failure `page_unreadable` (K7).
- Screens: “Import with AI” takes a link or a text, and offers pasting the text where a page can’t be opened (K7).
- Contract version 0.2.0: `importRecipe`, `POST /ai/recipe-imports`, reads and converts a recipe from a text and stores nothing (K7). `AiProvider` has `readRecipe`; new refusal `ai_no_recipe`. The settings card says what is sent, never sent and kept.
- Screens: “Import with AI” when starting a recipe, while AI is on, and the screen the text is given on, which can be stopped (K7).
- Contract version 0.1.0: the household turns AI helpers on, and the settings say who answers. The provider port, in-memory and SQLite storage.
- A provider on Anthropic's Messages API, and the settings card.
