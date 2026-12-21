"use client";
import { useMemo, useState } from "react";
import { catalogMessages } from "./messages.ts";

export function FoodCounter(props: { locale: "en" | "nl" }) {
  const [count, setCount] = useState(1);
  const t = useMemo(() => catalogMessages(props.locale), [props.locale]);
  return (
    <button type="button" onClick={() => { setCount(count + 1); }}>
      {t("food_count", { count })}
    </button>
  );
}
