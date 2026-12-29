"use client";
// What stands under "Needs attention": stock's lines, with recipes' word on what was being cooked and what can be made.
import { CookableLine, ShortRecipe } from "@gramstock/recipes-ui/attention";
import type { Locale } from "@gramstock/stock-ui/messages";
import { ExpiryLines, ShortfallLines } from "@gramstock/stock-ui/attention";

export function Attention(props: { locale: Locale }) {
  return (
    <>
      <ExpiryLines locale={props.locale} />
      <ShortfallLines locale={props.locale} cooked={(cookId, date, otherwise) => <ShortRecipe locale={props.locale} cookId={cookId} date={date} otherwise={otherwise} />} />
      <CookableLine locale={props.locale} />
    </>
  );
}
