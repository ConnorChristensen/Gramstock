// The nutrition screens' messages: typed from the English file, so a wrong key or a missing parameter is a compile error.
import ICU from "i18next-icu";
import { createInstance, type TFunction } from "i18next";
import en from "../messages/en.ts";
import nl from "../messages/nl.ts";
import { pseudoMessages, type PseudoLocale } from "@gramstock/shared/pseudo-locale";

/** The pseudo-locales are test languages made from the English messages (ERD section 13, rule 8). */
export type Locale = "en" | "nl" | PseudoLocale;

export const resources = {
  en: { nutrition: en },
  nl: { nutrition: nl },
  "en-XA": { nutrition: pseudoMessages(en, "en-XA") },
  "en-XB": { nutrition: pseudoMessages(en, "en-XB") },
} as const;

// Each module's UI package adds its own namespace to this map, so several modules' messages are typed together.
declare module "i18next" {
  interface ResourceNamespaceMap {
    nutrition: typeof en;
    // i18next's own types look for a default namespace called "translation": it is declared empty and never used.
    translation: { readonly unused: "" };
  }
  // The same in every module's UI package (TypeScript merges identical declarations): messages are checked down to their parameters.
  interface CustomTypeOptions {
    parseInterpolation: "icu";
    strictInterpolationChecks: true;
  }
}

export type NutritionMessages = TFunction<"nutrition">;

/** A translate function for one locale: no global state, so each request has its own. */
export function nutritionMessages(locale: Locale): NutritionMessages {
  const instance = createInstance();
  // With the resources given here, init finishes at once: nothing is loaded over the network.
  void instance.use(ICU).init({ lng: locale, fallbackLng: "en", resources, defaultNS: "nutrition", initAsync: false });
  return instance.getFixedT(locale, "nutrition");
}
