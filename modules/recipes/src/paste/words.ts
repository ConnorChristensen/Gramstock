// The vocabulary of the paste parser, in English and Dutch at once, since a Dutch household pastes English
// recipes too. These are words about measuring and preparing, not data about foods: no food is named here and
// none is a synonym of another. All are folded (`foldText`): lower case, without accents.

/** g, kg, ml and l: the only units an amount is filled in from, as nothing has to be converted but 1000 (E9a). */
export const METRIC: ReadonlyMap<string, { readonly measure: "g" | "ml"; readonly factor: 1 | 1000 }> = new Map(
  (
    [
      ["g", 1, ["g", "gr", "gram", "grams", "gramme", "grammes"]],
      ["g", 1000, ["kg", "kilo", "kilos", "kilogram", "kilograms"]],
      ["ml", 1, ["ml", "milliliter", "milliliters", "millilitre", "millilitres"]],
      ["ml", 1000, ["l", "liter", "liters", "litre", "litres"]],
    ] as const
  ).flatMap(([measure, factor, words]) => words.map((word) => [word, { measure, factor }] as const)),
);

/** Other units: taken off the name, and left for the person to weigh. */
export const UNITS: ReadonlySet<string> = new Set([
  ...["cup", "cups", "tsp", "teaspoon", "teaspoons", "tbsp", "tbs", "tablespoon", "tablespoons"],
  ...["oz", "ounce", "ounces", "lb", "lbs", "pound", "pounds", "pint", "pints", "quart", "quarts", "cl", "dl"],
  ...["el", "tl", "eetlepel", "eetlepels", "theelepel", "theelepels", "kop", "koppen", "kopje", "kopjes"],
]);

/** What a food comes or is counted in. It says something the amount doesn't, so it goes in the note. */
export const CONTAINERS: ReadonlySet<string> = new Set([
  ...["pinch", "pinches", "dash", "dashes", "handful", "handfuls", "bunch", "bunches", "clove", "cloves", "slice", "slices"],
  ...["sprig", "sprigs", "stick", "sticks", "can", "cans", "tin", "tins", "jar", "jars", "packet", "packets", "package", "packages"],
  ...["snufje", "snufjes", "mespunt", "handje", "handvol", "bos", "bosje", "teen", "tenen", "teentje", "teentjes", "plak", "plakken", "plakje", "plakjes"],
  ...["head", "heads", "cube", "cubes"],
  ...["takje", "takjes", "blik", "blikje", "blikjes", "pot", "potje", "potjes", "pak", "pakje", "pakjes", "zakje", "zakjes"],
]);

/**
 * How a food is picked or prepared, never which food it is: "melted butter" is butter. A word that makes another
 * thing to buy ("ground", "dried", "smoked", "cooked") is not one of them.
 */
export const DESCRIBING: ReadonlySet<string> = new Set([
  ...["ripe", "large", "small", "medium", "big", "fresh", "freshly", "melted", "softened", "chopped", "finely", "roughly", "coarsely", "thinly"],
  ...["sliced", "diced", "minced", "grated", "beaten", "peeled", "mashed", "packed", "heaped", "heaping", "level", "sifted", "cold", "warm"],
  ...["rijp", "rijpe", "grote", "kleine", "middelgrote", "vers", "verse", "gesmolten", "zachte", "gehakte", "fijngehakte", "fijngesneden", "gesneden"],
  ...["geraspte", "geperste", "geklopte", "geschilde", "koude", "warme", "volle", "afgestreken"],
]);

export const OPTIONAL: ReadonlySet<string> = new Set(["optional", "optioneel", "eventueel"]);

/** At the end of a line, these are its note. */
export const TO_TASTE: readonly string[] = ["to taste", "naar smaak", "for garnish", "to garnish", "garnish"];

/** "a pinch", "een snufje". */
export const ARTICLES: ReadonlySet<string> = new Set(["a", "an", "een"]);

/** "a pinch of nutmeg". */
export const OF: ReadonlySet<string> = new Set(["of", "van"]);

/** The last words of a name that a step leaves out: "vanilla" is what it calls vanilla extract. */
export const FORMS: ReadonlySet<string> = new Set(["extract", "essence", "aroma"]);
