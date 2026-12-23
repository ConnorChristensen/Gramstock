# L. Languages and regions

Part of the [Gramstock product requirements](../../prd.md). Priority: **M** = must have at launch, **L** = later, and [re-checked before building](../../contributing/docs.md#requirements). **For** names the [personas](../../personas/README.md) a requirement serves.

Gramstock is meant for households anywhere in the world, so languages and regional differences are part of the design from the start, not added after launch. That covers more than translating screens: food labels, food names, date labels, number formats, the first day of the week and the food databases all differ by country.

Metric stays the only measuring system everywhere (J5). Imperial units are out of scope.

## Who it's for
Every persona, in any country. The [organiser] and [members][member] read the app in their own language with their own formats; [nutrition trackers][nutrition tracker] need labels from different countries to mean the same thing.

## Requirements

### L1. Everything can be translated
**M** · For: [Organiser], [Member], [Nutrition tracker], [Host]

**Everything a person reads can be translated:** every screen, message, error, data-gap notice, guideline flag, accuracy note and invitation page. Nothing is shown in a fixed language. Gramstock **launches in two languages, English and Dutch**, so translation is proven by real use rather than assumed.

### L2. Each person picks their language
**M** · For: [Organiser], [Member], [Nutrition tracker]

The household has a default language and a **country**, chosen at first run (J1) from the device's settings and editable. The language sets the wording; the country sets regional defaults (L4, L5) and which data sources fit best (L10).

### L3. Locale formats
**M** · For: [Organiser], [Member], [Nutrition tracker]

**Dates, times and numbers follow the person's locale**, both shown and typed (the one exception is the digits typed from a package, whose order is the household's own setting, C6): "1.620 g" or "1,620 g", "19-12-2026" or "12/19/2026", a decimal comma or point. Typing an amount accepts the person's own decimal separator. Units are the metric symbols, shown the way the locale writes them.

### L4. Week start
**M** · For: [Organiser]

**The week starts on the day usual for the household's country** (Monday in most of Europe, Sunday in the US, Saturday in parts of the Middle East), and the household can change it. The planner (F1) and week totals (F6) use it.

### L5. kcal or kJ
**M** · For: [Nutrition tracker]

**Energy in kcal or kJ**, chosen per person, defaulting from the country (kJ in Australia, for example). Both are always correct conversions of the same value.

### L6. Plurals and grammar
**M** · For: [Organiser], [Member], [Nutrition tracker]

**Plurals and grammar follow each language's rules**, including languages with several plural forms: "1 egg, 2 eggs", and the equivalents in Polish or Arabic. Named portions (B7) the household types can have a plural form in the household's language.

### L7. Right-to-left languages
**M** · For: [Organiser], [Member], [Nutrition tracker]

**Right-to-left languages** (Arabic, Hebrew, Persian) lay out correctly: text, numbers, icons that point a direction, and the order of the screen. Tested from the start even though no right-to-left language ships at launch.

### L8. Built-in data is translated
**M** · For: [Organiser], [Nutrition tracker]

Nutrient names, the guideline's rules and explanations, food groups, shelf-life entries, the default meal slots (created in the household's language, then the household's own text), and the explanation of date labels.

### L9. Date labels in the country's words
**M** · For: [Organiser], [Member]

**Date labels in the country's own words.** When typing a printed date (C6), the app explains best before vs use by using the wording on that country's packages ("Tenminste houdbaar tot" vs "Te gebruiken tot" in the Netherlands, "Best before" vs "Use by" in the UK).

### L10. Food data in the household's language
**M** · For: [Organiser]

A product from Open Food Facts takes its name in the household's language when there is one, otherwise another language, marked as such. Matching shelf life (C3) and food groups (I3) works whatever the language of the food's name: it uses Open Food Facts' language-neutral category codes first, then words in the household's language. Searching USDA for loose products (B4) works only in English; the app says so instead of returning nothing silently.

### L11. Comparable nutrition labels
**M** · For: [Nutrition tracker]

**Nutrition labels from different countries are made comparable.** Carbohydrate means the same everywhere in Gramstock (excluding fibre, as on EU, UK and Australian labels); values from US labels and USDA, which include fibre, are converted, and a value that can't be converted is shown as a data gap (B11), not used as it is. Salt and sodium, kcal and kJ are converted the same way.

### L12. Search ignores case and accents
**M** · For: [Organiser], [Member]

**Search ignores case and accents** ("creme" finds "crème") and works in scripts written without spaces between words (Chinese, Japanese, Thai).

### L13. Names in any script
**M** · For: [Organiser], [Member]

Food, recipe, household and people names accept any language and script; people have one display name, not a first and last name.

### L14. Translators can contribute
**L** (re-check before building) · For: [Organiser], [Member], [Nutrition tracker]

**Translators can contribute** through a hosted translation platform, and a missing translation shows the English text rather than a blank or a code.

### L15. Regional food databases
**L** (re-check before building) · For: [Organiser], [Nutrition tracker]

**Regional food databases** for loose foods (L10), such as national food composition tables, each as an added data source when its licence allows.

### L16. Several names per food
**L** (re-check before building) · For: [Organiser], [Member]

**Several names per food**, for households that use more than one language.

### L17. Regional guidelines
**L** (re-check before building) · For: [Nutrition tracker]

Regional guidelines alongside the built-in WHO one (I2).

[organiser]: ../../personas/generic/organiser.md
[member]: ../../personas/generic/member.md
[nutrition tracker]: ../../personas/generic/nutrition-tracker.md
[host]: ../../personas/generic/host.md
