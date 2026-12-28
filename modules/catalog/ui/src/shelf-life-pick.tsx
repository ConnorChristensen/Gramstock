// "Shelf life" on a product's form (C2): ask for the date each time, use a shelf life, or values for this product only, which can
// be named there to become a shelf life for others. A named one is saved at once, being its own thing.
import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ChevronDown } from "lucide-react";
import { Button } from "@gramstock/ui/components/button";
import { Input } from "@gramstock/ui/components/input";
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

/** The shelf lives, each with its values under its name. */
export function ShelfLifePicker(props: { t: CatalogMessages; rows: readonly ShelfLifeListItem[]; chosen: PickDraft["typeId"]; onChoose: (id: ShelfLifeId) => void }) {
  const { t } = props;
  const [open, setOpen] = useState(false);
  const current = props.rows.find((row) => row.id === props.chosen);
  return (
    <div
      className="flex flex-col gap-1"
      onKeyDown={(event) => {
        if (event.key === "Escape" && open) {
          event.stopPropagation();
          setOpen(false);
        }
      }}
    >
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={current === undefined ? t("life_choose") : t("life_chosen", { name: current.name ?? "" })}
        className="flex min-h-11 items-center justify-between gap-2 rounded-lg border px-3 py-2 text-start"
        onClick={() => { setOpen(!open); }}
      >
        {current === undefined ? <span>{t("life_choose")}</span> : <Described t={t} row={current} />}
        <ChevronDown aria-hidden="true" className="size-4 shrink-0" />
      </button>
      {open ? (
        <div role="listbox" aria-label={t("life_list")} className="flex max-h-64 flex-col overflow-y-auto rounded-lg border">
          {props.rows.length === 0 ? <p className="p-3 text-muted-foreground">{t("life_list_empty")}</p> : null}
          {props.rows.map((row) => (
            <button key={row.id} type="button" role="option" aria-selected={row.id === props.chosen} className="px-3 py-2 text-start hover:bg-muted aria-selected:bg-muted" onClick={() => { props.onChoose(row.id); setOpen(false); }}>
              <Described t={t} row={row} />
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

function Described(props: { t: CatalogMessages; row: ShelfLifeListItem }) {
  return (
    <span className="flex flex-col">
      <span className="font-medium">{props.row.name}</span>
      <span className="text-muted-foreground">{describeShelfLife(props.t, props.row)}</span>
    </span>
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
