# L. Languages and regions: data model

Part of the [Gramstock ERD](../../erd.md). Requirements: [prd.md](prd.md). Modules: every module, through the rules in the [overview](../../erd.md#13-languages-and-regions); a few fields in **identity**, **catalog**, **stock**, **nutrition** and **planner**.

## Design notes
- **The backend never sends sentences.** APIs, events, errors, data gaps (B11), guideline flags (F7) and accuracy notes (F11) carry a **code and typed parameters** (`{ code: "recipes.cannot_calculate", food_id, missing: "density" }`). The UI turns them into text in the reader's language. This keeps every contract language-neutral and lets any client translate. The only text the server writes itself is email, rendered by the host in the recipient's language.
- **Household content stays as typed.** Food, recipe and step text, and slot names are the household's own words in the household's language. Gramstock doesn't translate them. Several names per food is later (L16).
- **Built-in data has codes; its words live in message files.** Nutrients, food groups, guideline rules, shelf-life entries and default slot names are identified by stable codes. Their names and explanations are translated in each module's message files, like any other text, so adding a language needs no data migration.
- **Formatting uses the platform's locale data** (the Unicode CLDR data behind the JavaScript `Intl` APIs) for numbers, units, dates, plural rules, sorting and the usual first day of the week. Gramstock keeps no locale tables of its own.
- **Amounts and nutrients are stored one way everywhere:** decimals in g or ml, energy in kcal, salt (not sodium), carbohydrate excluding fibre. Conversions to what a person sees (kJ) happen on display; conversions from what a source supplies happen in the source adapter, on the way in (L11).

## New fields on existing tables
Each is defined in its own feature ERD; listed here so the whole of L is in one place.

| Table | Field | Type | Notes |
|---|---|---|---|
| `identity_user` ([A](../a-accounts-and-households/erd.md)) | `locale` | text | already there: a BCP 47 tag such as `nl-NL`; the person's language and formats (L1–L3) |
| `identity_household` ([A](../a-accounts-and-households/erd.md)) | `locale` | text | default language for household-wide text: emails to someone not yet signed up, default slot names (L2, L8) |
| `identity_household` ([A](../a-accounts-and-households/erd.md)) | `country` | text | ISO 3166-1 alpha-2, e.g. `NL`; regional defaults and data sources (L2, L4, L5, L9, L10) |
| `planner_household_settings` ([F](../f-week-planner/erd.md)) | `week_start` | enum(mon … sun) | new table; default from the country (L4) |
| `nutrition_person_settings` ([I](../i-targets-and-guidelines/erd.md)) | `energy_unit` | enum(kcal, kJ) | default from the country (L5) |
| `catalog_named_portion` ([B](../b-foods/erd.md)) | `plural_forms` | json, null | the portion's name per plural category of the household's language (`one`, `few`, `many`, `other`) (L6) |
| `catalog_external_ref` ([B](../b-foods/erd.md)) | `name_language` | text, null | the language of the name taken from the source, when it isn't the household's (L10) |
| `stock_shelf_life_match` ([C](../c-expiry-defaults/erd.md)) | `language` | text, null | for `name_keyword` rules: the language the keyword is in; null for Open Food Facts category codes, which are language-neutral (L10) |
| `nutrition_food_value` ([B](../b-foods/erd.md)) | – | – | no new field: `carbohydrate` always excludes fibre, `salt` is salt, `energy_kcal` is kcal; adapters convert before writing (L11) |

Built-in names (`stock_shelf_life_reference.name`, `nutrition_food_group.name`, `nutrition_guideline.name`) become codes, with the words in message files (L8).

## Converting source data (L11)
Done in each source adapter in `sources/`, before anything is written; the user confirms the result as for any pre-filled value.

| Source gives | Stored as | If it can't be converted |
|---|---|---|
| total carbohydrate, including fibre (US labels; USDA "carbohydrate, by difference") | carbohydrate − fibre | fibre unknown: no carbohydrate value, listed as a data gap naming the reason |
| sodium | salt = sodium × 2.5 | – |
| energy in kJ only | kcal = kJ ÷ 4.184 | – |
| values per serving (some US labels) | per 100 g/ml, using the serving's weight | serving weight unknown: refused, data gap |

Which basis a source uses is a fixed property of the adapter (USDA always includes fibre). For Open Food Facts it depends on the country whose label was entered, which the adapter reads from the product record; if that can't be told, carbohydrate is treated as unknown rather than guessed.

## Search (L12)
Search compares a **folded** form of names: Unicode NFC, lower case, accents removed, and for scripts without word spaces, a substring match instead of a word match. Folding is the storage adapter's business (an index or a stored copy it keeps in step); the source of truth is the name as typed. The folding itself is one function in `shared/` (`foldText`), so every adapter folds the same way, and `foldedWords` splits a name into folded words. Limits: accents are removed only from Latin and Greek letters, because in other scripts the marks carry meaning (Devanagari vowel signs, Cyrillic й); letters that don't split into a base letter and a mark (ø, ł, đ, æ) are kept, so "Ørsted" doesn't match "Orsted" until a named source for such a mapping is chosen; and `foldedWords` relies on the runtime's word segmentation, which differs by runtime and has only been tried on Thai, in Bun.

## Not stored
- Translations: message files in each module's `ui/messages/` and, for email, in `host/messages/`, one file per language.
- The usual first day of the week, decimal separators, date formats and plural rules: from CLDR at run time.
