// The stock view's level of grouping (D13), kept in this browser so it is the same after leaving the page and coming back.
// The server cannot read it, so it renders the default and the browser then shows the stored one. Where the browser refuses
// storage, the level is only kept until the page is left.
import { useState, useSyncExternalStore } from "react";

const KEY = "gramstock.stock.level";
const DEFAULT = 1;

function read(): number {
  try {
    const stored = window.localStorage.getItem(KEY);
    const level = stored === null || stored === "" ? DEFAULT : Number(stored);
    return Number.isInteger(level) && level >= 0 ? level : DEFAULT;
  } catch {
    return DEFAULT;
  }
}

const subscribe = () => () => undefined;

export function useStoredLevel(): [number, (level: number) => void] {
  const stored = useSyncExternalStore(subscribe, read, () => DEFAULT);
  const [chosen, setChosen] = useState<number | null>(null);
  const choose = (level: number) => {
    setChosen(level);
    try {
      window.localStorage.setItem(KEY, String(level));
    } catch {
      // Storage is full or blocked: the choice still holds on this page.
    }
  };
  return [chosen ?? stored, choose];
}
