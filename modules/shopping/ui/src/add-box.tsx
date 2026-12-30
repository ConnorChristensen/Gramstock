"use client";
// The box that adds to the list: a food picked from those it finds, with an amount if wanted, or else the words as
// typed (G4). Words that are exactly a food's name are that food.
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { useId, useState } from "react";
import type { FoodViewWire } from "@gramstock/catalog-contract/wire";
import { newId, ShoppingEntryId } from "@gramstock/shared/ids";
import { exactFirst, foldText, normalizeText } from "@gramstock/shared/text";
import { Alert, AlertDescription } from "@gramstock/ui/components/alert";
import { Button } from "@gramstock/ui/components/button";
import { Input } from "@gramstock/ui/components/input";
import { parseAmount } from "./amount.ts";
import { useShoppingApi } from "./api.tsx";
import { errorMessage } from "./errors.ts";
import { useFoodName } from "./foods.ts";
import type { ShoppingMessages } from "./messages.ts";

/** The most foods listed at once: past it, the person types more. */
const MOST_LISTED = 6;
/** Free text has at most this many characters. */
const MAX_TEXT = 200;

export function AddBox({ t, locale }: { t: ShoppingMessages; locale: string }) {
  const api = useShoppingApi();
  const client = useQueryClient();
  const id = useId();
  const nameOf = useFoodName(locale);
  const foods = useQuery(api.catalog.listFoods.queryOptions());
  const [text, setText] = useState("");
  const [chosen, setChosen] = useState<FoodViewWire | null>(null);
  const [amount, setAmount] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [badAmount, setBadAmount] = useState(false);
  // Kept until the add succeeds, so that trying again is the same request (ERD rule 6.8).
  const [entryId, setEntryId] = useState(() => newId(ShoppingEntryId));
  const add = useMutation(
    api.shopping.addEntry.mutationOptions({
      onSuccess: async () => {
        setText("");
        setChosen(null);
        setAmount("");
        setEntryId(newId(ShoppingEntryId));
        await client.invalidateQueries({ queryKey: api.shopping.key() });
      },
    }),
  );

  const words = normalizeText(text).trim();
  const wanted = foldText(words);
  const choices = (foods.data ?? []).map((view) => ({ view, label: nameOf(view) }));
  const matches = wanted === "" ? [] : exactFirst(choices.filter((choice) => foldText(choice.label).includes(wanted)), words, (choice) => [choice.label, choice.view.food.name]);
  const listed = matches.slice(0, MOST_LISTED);
  const listOpen = open && chosen === null && wanted !== "";
  const current = Math.min(active, listed.length - 1);
  const optionId = (index: number) => `${id}-option-${String(index)}`;
  const choose = (index: number) => {
    const choice = listed[index];
    if (choice !== undefined) {
      setChosen(choice.view);
      setOpen(false);
    }
  };
  const submit = () => {
    const food = chosen ?? choices.find((choice) => foldText(choice.label) === wanted || foldText(choice.view.food.name) === wanted)?.view ?? null;
    const parsed = parseAmount(food === null ? "" : amount);
    setBadAmount(!parsed.ok);
    if (add.isPending || !parsed.ok || (food === null && words === "")) {
      return;
    }
    add.mutate(food === null ? { id: entryId, free_text: words } : { id: entryId, food_id: food.food.id, amount: parsed.value });
  };
  return (
    <form className="flex flex-col gap-2" onSubmit={(event) => { event.preventDefault(); submit(); }} noValidate>
      <div className="flex flex-wrap items-start gap-2">
        <div className="relative min-w-0 flex-1 md:max-w-md">
          <Plus className="pointer-events-none absolute start-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <Input
            role="combobox"
            aria-label={t("add_placeholder")}
            aria-expanded={listOpen}
            aria-controls={`${id}-list`}
            aria-autocomplete="list"
            aria-activedescendant={listOpen && current >= 0 ? optionId(current) : undefined}
            autoComplete="off"
            dir="auto"
            maxLength={MAX_TEXT}
            className="h-11 ps-8 md:h-9"
            placeholder={t("add_placeholder")}
            value={chosen === null ? text : nameOf(chosen)}
            onBlur={() => { setOpen(false); }}
            onChange={(event) => {
              setText(event.target.value);
              setChosen(null);
              setAmount("");
              setBadAmount(false);
              add.reset();
              setActive(0);
              setOpen(true);
            }}
            onKeyDown={(event) => {
              if (event.key === "ArrowDown" || event.key === "ArrowUp") {
                event.preventDefault();
                setActive(listOpen ? Math.max(0, Math.min(listed.length - 1, current + (event.key === "ArrowDown" ? 1 : -1))) : 0);
                setOpen(true);
              } else if (event.key === "Enter" && listOpen && current >= 0) {
                event.preventDefault();
                choose(current);
              } else if (event.key === "Escape") {
                setOpen(false);
              }
            }}
          />
          {listOpen ? (
            // Pressing in the list must not take focus from the box, which would close the list before the choice is made.
            <div className="absolute inset-x-0 top-full z-20 mt-1 flex flex-col rounded-lg border bg-popover p-1 text-sm shadow-lg" onMouseDown={(event) => { event.preventDefault(); }}>
              <div id={`${id}-list`} role="listbox" aria-label={t("add_placeholder")} className="flex flex-col">
                {listed.map((choice, index) => (
                  <button
                    key={choice.view.food.id}
                    id={optionId(index)}
                    type="button"
                    role="option"
                    tabIndex={-1}
                    aria-selected={index === current}
                    className={`flex min-h-11 items-center justify-between gap-2 rounded-md px-2.5 py-1.5 text-start md:min-h-9 ${index === current ? "bg-muted" : ""}`}
                    onClick={() => { choose(index); }}
                  >
                    <bdi className="min-w-0 break-words">{choice.label}</bdi>
                    <span className="shrink-0 text-muted-foreground">{t(choice.view.kind === "product" ? "kind_product" : "kind_category")}</span>
                  </button>
                ))}
              </div>
              {matches.length > MOST_LISTED ? <p className="px-2.5 py-1 text-muted-foreground">{t("picker_more", { count: matches.length - MOST_LISTED })}</p> : null}
              {listed.length === 0 ? <p className="px-2.5 py-2 text-muted-foreground">{t(foods.isError ? "picker_failed" : foods.isPending ? "loading" : "picker_as_typed")}</p> : null}
            </div>
          ) : null}
        </div>
        {chosen === null ? null : (
          <div className="relative w-36">
            <Input
              inputMode="decimal"
              aria-label={t("amount_label")}
              aria-invalid={badAmount}
              autoFocus
              autoComplete="off"
              className="h-11 pe-9 md:h-9"
              placeholder={t("amount_label")}
              value={amount}
              onChange={(event) => { setAmount(event.target.value); setBadAmount(false); }}
            />
            <span className="pointer-events-none absolute end-2.5 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">{chosen.food.measure}</span>
          </div>
        )}
        <Button type="submit" variant="outline" className="h-11 px-4 md:h-9" disabled={add.isPending}>{t(add.isPending ? "adding" : "add")}</Button>
      </div>
      {badAmount ? <p role="alert" className="text-sm text-destructive">{t("amount_invalid")}</p> : null}
      {add.isError ? (
        <Alert variant="destructive">
          <AlertDescription>{errorMessage(t, add.error)}</AlertDescription>
        </Alert>
      ) : null}
    </form>
  );
}
