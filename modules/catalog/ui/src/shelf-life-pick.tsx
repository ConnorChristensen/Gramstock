// "Shelf life" on a product's form (C2): ask for the date each time, use a shelf life, or values for this product only, which can
// be named there to become a shelf life for others. A named one is saved at once, being its own thing.
import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Button } from "@gramstock/ui/components/button";
import { Input } from "@gramstock/ui/components/input";
import { SearchSelect } from "@gramstock/ui/components/search-select";
import { newId, ShelfLifeId } from "@gramstock/shared/ids";
import type { ShelfLifeListItem } from "@gramstock/stock-contract/inputs";
import type { CatalogApi } from "./api.tsx";
import { errorMessage } from "./errors.ts";
import type { CatalogMessages } from "./messages.ts";
import { RequiredMark } from "./required-mark.tsx";
import { Segments, ShelfLifeFields } from "./shelf-life-fields.tsx";
import { describeShelfLife, readValues, shelfNameKey, twinOf, type PickDraft } from "./shelf-life-model.ts";

/** What goes with the choice made: boxed on a wide screen. */
const BOX = "flex flex-col gap-2 md:rounded-lg md:border md:p-3.5";

export function ShelfLifePick(props: {
  t: CatalogMessages;
  stock: NonNullable<CatalogApi["stock"]>;
  draft: PickDraft;
  /** Undefined while they load. */
  shelfLives: readonly ShelfLifeListItem[] | undefined;
  /** C2a: where a suggested pick is from, or null. */
  note?: string | null;
  onChange: (draft: PickDraft) => void;
}) {
  const { t, draft } = props;
  const rows = props.shelfLives ?? [];
  const set = (patch: Partial<PickDraft>) => { props.onChange({ ...draft, ...patch }); };
  return (
    <fieldset className="flex flex-col gap-3 text-sm">
      <legend className="font-medium">
        {t("life_legend")}
        <RequiredMark />
      </legend>
      {props.note == null ? null : <p role="status" className="text-muted-foreground">{props.note}</p>}
      {(["ask", "type", "own"] as const).map((mode) => (
        <label key={mode} className="flex min-h-11 items-center gap-2 font-medium">
          <input type="radio" name="shelf-life-mode" className="size-5" checked={draft.mode === mode} onChange={() => { set({ mode }); }} />
          {t(`life_mode_${mode}`)}
        </label>
      ))}
      {draft.mode === "ask" ? (
        <div className={BOX}>
          <p className="font-medium">
            {t("life_kind_label")}
            <RequiredMark />
          </p>
          <Segments label={t("life_kind_label")} value={draft.ask} options={(["best_before", "use_by"] as const).map((kind) => ({ value: kind, label: t(`life_${kind}`) }))} onChange={(ask) => { set({ ask }); }} />
          <p className="text-muted-foreground">{t("life_ask_hint")}</p>
        </div>
      ) : draft.mode === "type" ? (
        <div className={BOX}>
          <ShelfLifePicker t={t} rows={rows} chosen={draft.typeId} onChoose={(typeId) => { set({ typeId }); }} />
          <p className="text-muted-foreground">{t("life_type_hint")}</p>
          {/* In a new tab, so what is typed here stays. */}
          <a href="/foods/shelf-lives" target="_blank" rel="noreferrer" className="inline-flex min-h-11 w-fit items-center font-medium underline underline-offset-4 md:min-h-7">{t("life_change")}</a>
        </div>
      ) : (
        <div className={BOX}>
          <Own {...props} />
        </div>
      )}
    </fieldset>
  );
}

/** The shelf lives, searched by name, each with its values under it. */
export function ShelfLifePicker(props: { t: CatalogMessages; rows: readonly ShelfLifeListItem[]; chosen: PickDraft["typeId"]; onChoose: (id: ShelfLifeId) => void }) {
  const { t, rows } = props;
  return (
    <SearchSelect
      label={t("life_legend")}
      placeholder={t("life_choose")}
      empty={t(rows.length === 0 ? "life_list_empty" : "life_list_no_match")}
      choices={rows.map((row) => ({ value: row.id, label: row.name ?? "", detail: describeShelfLife(t, row) }))}
      chosen={props.chosen === "" ? null : props.chosen}
      choose={(value) => {
        const row = rows.find((each) => each.id === value);
        if (row !== undefined) {
          props.onChoose(row.id);
        }
      }}
    />
  );
}

/** Values for this product only, with the way to give them a name. */
function Own(props: Parameters<typeof ShelfLifePick>[0]) {
  const { t, stock, draft } = props;
  const rows = props.shelfLives ?? [];
  const queryClient = useQueryClient();
  const [naming, setNaming] = useState<{ id: ShelfLifeId; name: string } | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const values = readValues(draft.own);
  const twin = twinOf(draft.own, rows);
  const taken = naming !== null && rows.some((row) => shelfNameKey(row.name ?? "") === shelfNameKey(naming.name));
  const keep = useMutation({
    mutationFn: async (named: { id: ShelfLifeId; name: string }) => {
      if (values !== null) {
        await stock.createShelfLife.call({ ...values, ...named });
      }
    },
    onSuccess: async (_, named) => {
      await queryClient.invalidateQueries({ queryKey: stock.listShelfLives.key() });
      setNaming(null);
      props.onChange({ ...draft, mode: "type", typeId: named.id });
    },
    onError: (error) => {
      setFailure(errorMessage(t, error));
    },
  });
  return (
    <div className="flex flex-col gap-3">
      <ShelfLifeFields t={t} draft={draft.own} onChange={(own) => { setFailure(null); props.onChange({ ...draft, own }); }} />
      {twin !== null ? (
        <div role="status" className="flex flex-col items-start gap-1">
          <p>{t("life_same", { name: twin.name ?? "" })}</p>
          <Button type="button" variant="outline" className="h-11" onClick={() => { props.onChange({ ...draft, mode: "type", typeId: twin.id }); }}>{t("life_use", { name: twin.name ?? "" })}</Button>
        </div>
      ) : values === null ? null : naming === null ? (
        <div className="flex flex-col items-start gap-1">
          <Button type="button" variant="outline" className="h-11" onClick={() => { setFailure(null); setNaming({ id: newId(ShelfLifeId), name: "" }); }}>{t("life_save_as")}</Button>
          <p className="text-muted-foreground">{t("life_save_as_hint")}</p>
        </div>
      ) : (
        <div className="flex flex-col gap-2">
          <label className="flex flex-col gap-1 font-medium">
            <span>
              {t("life_name_label")}
              <RequiredMark />
            </span>
            <Input
              className="h-11"
              autoFocus
              value={naming.name}
              aria-invalid={taken}
              onChange={(event) => { setFailure(null); setNaming({ ...naming, name: event.target.value }); }}
              onKeyDown={(event) => {
                // Enter names the shelf life, not the whole food.
                if (event.key === "Enter") {
                  event.preventDefault();
                  if (!taken && naming.name.trim() !== "" && !keep.isPending) {
                    keep.mutate(naming);
                  }
                }
              }}
            />
          </label>
          {taken ? <p role="alert" className="text-destructive">{t("life_name_taken")}</p> : null}
          {failure === null ? null : <p role="alert" className="text-destructive">{failure}</p>}
          <div className="flex gap-2">
            <Button type="button" className="h-11" disabled={taken || naming.name.trim() === "" || keep.isPending} onClick={() => { keep.mutate(naming); }}>{t("life_save_named")}</Button>
            <Button type="button" variant="outline" className="h-11" onClick={() => { setNaming(null); }}>{t("life_cancel")}</Button>
          </div>
        </div>
      )}
    </div>
  );
}
