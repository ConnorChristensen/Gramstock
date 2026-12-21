"use client";
import { useState } from "react";
import { food_count } from "./generated/paraglide/messages.js";

export function FoodCounter(props: { locale: "en" | "nl" }) {
  const [count, setCount] = useState(1);
  return (
    <button type="button" onClick={() => { setCount(count + 1); }}>
      {food_count({ count }, { locale: props.locale })}
    </button>
  );
}
