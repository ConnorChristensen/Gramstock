"use client";
// A step's timers in the recipe editor (E1): a name and how long. They are started in cook mode.
import { Plus, Timer, X } from "lucide-react";
import { MAX_TIMERS_PER_STEP } from "@gramstock/recipes-contract/records";
import { Button } from "@gramstock/ui/components/button";
import { newId, RecipeStepId } from "@gramstock/shared/ids";
import { BOX, FieldError, IconButton } from "./editor-parts.tsx";
import { MAX_TIMER_NAME, type TimeUnit, type TimerDraft } from "./editor-model.ts";
import type { RecipesMessages } from "./messages.ts";

export function TimerFields(props: {
  t: RecipesMessages;
  step: number;
  timers: readonly TimerDraft[];
  /** What is wrong with one, by its key, in words. */
  problemOf: (key: string) => string | null;
  onChange: (timers: readonly TimerDraft[]) => void;
}) {
  const { t, timers, onChange } = props;
  const change = (key: string, patch: Partial<TimerDraft>) => { onChange(timers.map((timer) => (timer.key === key ? { ...timer, ...patch } : timer))); };
  return (
    <>
      {timers.map((timer) => {
        const problem = props.problemOf(timer.key);
        const name = timer.name.trim();
        return (
          <div key={timer.key} role="group" aria-label={name === "" ? t("timer_unnamed") : t("timer_group", { name })} className="flex flex-col gap-2 rounded-lg border p-2">
            <div className="flex items-center gap-2">
              <Timer className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              <input
                className={`${BOX} h-11 w-full min-w-0 md:h-8`}
                aria-label={t("timer_name")}
                placeholder={t("timer_name_hint")}
                maxLength={MAX_TIMER_NAME}
                // One just added is where the typing goes next.
                autoFocus={timer.fresh === true}
                aria-invalid={problem !== null && name === ""}
                value={timer.name}
                onChange={(event) => { change(timer.key, { name: event.target.value }); }}
              />
              <IconButton label={t("timer_remove", { name })} onClick={() => { onChange(timers.filter((other) => other.key !== timer.key)); }}>
                <X className="size-4" aria-hidden="true" />
              </IconButton>
            </div>
            <div className="flex items-center gap-2 ps-6">
              <input
                className={`${BOX} h-11 w-20 shrink-0 text-end tabular-nums md:h-8`}
                aria-label={t("timer_length")}
                inputMode="decimal"
                aria-invalid={problem !== null && name !== ""}
                value={timer.length}
                onChange={(event) => { change(timer.key, { length: event.target.value }); }}
              />
              <select
                className={`${BOX} h-11 w-32 shrink-0 py-0 md:h-8`}
                aria-label={t("timer_unit")}
                value={timer.unit}
                onChange={(event) => { const unit: TimeUnit = event.target.value === "s" ? "s" : event.target.value === "h" ? "h" : "min"; change(timer.key, { unit }); }}
              >
                <option value="s">{t("unit_seconds")}</option>
                <option value="min">{t("unit_minutes")}</option>
                <option value="h">{t("unit_hours")}</option>
              </select>
            </div>
            {problem === null ? null : <div className="ps-6"><FieldError text={problem} /></div>}
          </div>
        );
      })}
      <div>
        <Button type="button" variant="ghost" className="h-11 px-3" aria-label={t("timer_add_to", { number: props.step })} disabled={timers.length >= MAX_TIMERS_PER_STEP} onClick={() => { onChange([...timers, { key: newId(RecipeStepId), name: "", length: "", unit: "min", fresh: true }]); }}>
          <Plus className="size-4" aria-hidden="true" />
          {t("timer_add")}
        </Button>
      </div>
    </>
  );
}
