// The food form's messages: typed from the English file, so a wrong key or a missing parameter is a compile error.
import ICU from "i18next-icu";
import { createInstance, type TFunction } from "i18next";
import en from "../messages/en.ts";
import nl from "../messages/nl.ts";

export type Locale = "en" | "nl";

export const resources = { en: { catalog: en }, nl: { catalog: nl } } as const;

// Each module's UI package adds its own namespace to this map, so several modules' messages are typed together.
declare module "i18next" {
  interface ResourceNamespaceMap {
    catalog: typeof en;
    // i18next's own types look for a default namespace called "translation": it is declared empty and never used.
    translation: { readonly unused: "" };
  }
  // The same in every module's UI package (TypeScript merges identical declarations): messages are checked down to their parameters.
  interface CustomTypeOptions {
    parseInterpolation: "icu";
    strictInterpolationChecks: true;
  }
}

export type CatalogMessages = TFunction<"catalog">;

/** A translate function for one locale: no global state, so each request has its own. */
export function catalogMessages(locale: Locale): CatalogMessages {
  const instance = createInstance();
  // With the resources given here, init finishes at once: nothing is loaded over the network.
  void instance.use(ICU).init({ lng: locale, fallbackLng: "en", resources, defaultNS: "catalog", initAsync: false });
  return instance.getFixedT(locale, "catalog");
}
