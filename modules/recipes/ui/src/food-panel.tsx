"use client";
// A food opened beside a recipe's or a template's page (E1): beside it on a wide screen, over it on a phone. The shell gives what the
// panel shows, since this module can't import the catalog's or stock's screens.
import { X } from "lucide-react";
import { useRef, useState, type ReactNode } from "react";
import type { FoodId } from "@gramstock/shared/ids";
import { Button } from "@gramstock/ui/components/button";
import { Dialog, DialogContent, DialogTitle } from "@gramstock/ui/components/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@gramstock/ui/components/tabs";
import { useMediaQuery } from "@gramstock/ui/hooks/use-media-query";
import type { RecipesMessages } from "./messages.ts";

/** From this width a food opens beside the page; below it, over it. */
const WIDE = "(min-width: 1024px)";

type FoodPanel = (foodId: FoodId) => ReactNode;

/** `stock` is left out without the stock module, and then the panel has no tabs. */
export interface FoodPanelContents {
  readonly food: FoodPanel;
  readonly stock?: FoodPanel | undefined;
}

type PanelTab = "stock" | "food";

/** Which food is open, and in which tab. */
export function useFoodPanel() {
  const [chosen, setChosen] = useState<FoodId | null>(null);
  // Kept from one food to the next, so their stock can be looked through one after another.
  const [tab, setTab] = useState<PanelTab>("stock");
  // What opened the panel, so that closing it beside the page puts the focus back there (the modal does so itself).
  const opener = useRef<HTMLButtonElement | null>(null);
  return {
    chosen,
    tab,
    setTab,
    choose: (id: FoodId, button: HTMLButtonElement) => {
      opener.current = button;
      setChosen(id);
    },
    dismiss: () => { setChosen(null); },
    close: () => {
      setChosen(null);
      opener.current?.focus();
    },
  };
}

/** The page, with the chosen food beside or over it. The page stays the same element, so what is typed in it stays. */
export function BesideFood(props: { t: RecipesMessages; panel: ReturnType<typeof useFoodPanel>; name: string; children: ReactNode } & FoodPanelContents) {
  const { t, panel, name } = props;
  const { chosen } = panel;
  const wide = useMediaQuery(WIDE);
  // A form of its own for each food: what was typed for one never shows under another's name.
  const contents = chosen === null ? null : <FoodPanels key={chosen} t={t} foodId={chosen} food={props.food} stock={props.stock} tab={panel.tab} onTab={panel.setTab} />;
  return (
    <div className="flex flex-1 items-start">
      <div className="min-w-0 flex-1">{props.children}</div>
      {wide && chosen !== null ? (
        <aside className="sticky top-0 flex h-dvh w-[25rem] shrink-0 flex-col overflow-y-auto border-s bg-background text-sm" aria-label={name}>
          <div className="flex items-start justify-between gap-2 border-b p-4">
            <h2 className="text-base font-medium break-words"><bdi>{name}</bdi></h2>
            <Button type="button" variant="ghost" size="icon-sm" aria-label={t("food_close")} onClick={panel.close}>
              <X aria-hidden="true" />
            </Button>
          </div>
          {contents}
        </aside>
      ) : null}
      {!wide && chosen !== null ? (
        <Dialog open onOpenChange={(isOpen) => { if (!isOpen) { panel.dismiss(); } }}>
          {/* Focus goes to the sheet itself, so opening it doesn't bring up a phone's keyboard. */}
          <DialogContent aria-describedby={undefined} onOpenAutoFocus={focusItself} closeLabel={t("food_close")} className="top-0 start-auto end-0 flex h-dvh max-w-full translate-x-0 translate-y-0 flex-col gap-0 overflow-y-auto rounded-none p-0 sm:max-w-full md:max-w-[25rem] rtl:translate-x-0">
            <DialogTitle className="border-b p-4 pe-12 break-words"><bdi>{name}</bdi></DialogTitle>
            {contents}
          </DialogContent>
        </Dialog>
      ) : null}
    </div>
  );
}

/** The food's stock, then the food itself, one tab each. Both stay as they are while the other shows, so nothing typed is lost by looking. */
function FoodPanels(props: { t: RecipesMessages; foodId: FoodId; tab: PanelTab; onTab: (tab: PanelTab) => void } & FoodPanelContents) {
  const { t, foodId, stock } = props;
  if (stock === undefined) {
    return <div>{props.food(foodId)}</div>;
  }
  return (
    <Tabs value={props.tab} onValueChange={(value) => { props.onTab(value === "stock" ? "stock" : "food"); }} className="gap-0">
      <TabsList className="mx-4 mt-3 w-auto self-stretch group-data-horizontal/tabs:h-9 max-md:group-data-horizontal/tabs:h-11">
        <TabsTrigger value="stock">{t("tab_stock")}</TabsTrigger>
        <TabsTrigger value="food">{t("tab_food")}</TabsTrigger>
      </TabsList>
      <TabsContent value="stock" forceMount hidden={props.tab !== "stock"} className="pt-1">{stock(foodId)}</TabsContent>
      <TabsContent value="food" forceMount hidden={props.tab !== "food"}>{props.food(foodId)}</TabsContent>
    </Tabs>
  );
}

function focusItself(event: Event) {
  event.preventDefault();
  if (event.target instanceof HTMLElement) {
    event.target.focus();
  }
}

/** A food's name, which opens it (E1). Underlined only lightly, so a list of them still reads as a list. */
export function FoodButton(props: { id: FoodId; name: string; chosen: FoodId | null; onChoose: (id: FoodId, button: HTMLButtonElement) => void; className: string }) {
  return (
    <button
      type="button"
      aria-expanded={props.id === props.chosen}
      className={`${props.className} items-center text-start break-words underline decoration-muted-foreground/50 underline-offset-4 outline-none hover:decoration-foreground focus-visible:ring-3 focus-visible:ring-ring/50 max-md:min-h-11`}
      onClick={(event) => { props.onChoose(props.id, event.currentTarget); }}
    >
      {props.name}
    </button>
  );
}

/**
 * A card from another module that shows beside the steps and can open a food of its own naming, such as nutrition.
 * `madeG` is what the batch being looked at makes (E7), null while that can't be said.
 */
export type FoodCard = (onOpenFood: (id: FoodId, button: HTMLButtonElement) => void, madeG: number | null) => ReactNode;
