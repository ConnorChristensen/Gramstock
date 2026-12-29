// The targets, "How close counts" and the limits of the settings card (I1, I2): the boxes, what is wrong with them while
// typing, and what the percentages mean for each target that is filled in.
import { useId } from "react";
import type { SetTargetsInput, TargetsView } from "@gramstock/nutrition-contract/inputs";
import { LimitCode, LIMITS } from "@gramstock/nutrition-contract/limits";
import { TARGET_NUTRIENTS, type TargetNutrient } from "@gramstock/nutrition-contract/nutrients";
import type { EnergyUnit } from "@gramstock/nutrition-contract/records";
import { formatNutrient, KJ_PER_KCAL } from "@gramstock/shared/format-nutrient";
import { Input } from "@gramstock/ui/components/input";
import { Mark } from "@gramstock/ui/components/mark";
import type { NutritionMessages } from "./messages.ts";

export type TargetField = TargetNutrient | "near" | "close" | `limit_${LimitCode}`;
/** What the person typed, for the boxes they changed. */
export type TypedTargets = Partial<Readonly<Record<TargetField, string>>>;

/** More than anyone eats in a day; the module takes no more either. */
const MOST = 1_000_000;

interface Box {
  readonly text: string;
  /** In kcal or grams; null while empty or wrong. */
  readonly amount: number | null;
  readonly bad: boolean;
}

export interface Checked {
  readonly boxes: Readonly<Record<TargetNutrient, Box>>;
  readonly near: { readonly text: string; readonly value: number | null };
  readonly close: { readonly text: string; readonly value: number | null; readonly tooNarrow: boolean };
  readonly limits: Readonly<Record<LimitCode, Box>>;
  readonly bad: boolean;
  /** What to save; null when nothing differs from what is saved, or a box is wrong. */
  readonly input: Omit<SetTargetsInput, "expected_updated_at"> | null;
}

const thousandth = (number: number): number => Math.round(number * 1000) / 1000;

function percentOf(text: string): number | null {
  const number = Number(text.trim());
  return /^\d+$/u.test(text.trim()) && number >= 1 && number <= 99 ? number : null;
}

/** A box as typed, or as saved while untouched. `factor` turns a saved amount into the unit shown. */
function boxOf(text: string | undefined, before: number | null, factor: number, decimals: number, most: number, locale: string): Box {
  // A box left as it was keeps its saved amount exactly, whatever unit it is shown in.
  if (text === undefined) {
    const shown = before === null ? "" : new Intl.NumberFormat(locale, { useGrouping: false, maximumFractionDigits: decimals }).format(before * factor);
    return { text: shown, amount: before, bad: false };
  }
  const trimmed = text.trim();
  if (trimmed === "") {
    return { text, amount: null, bad: false };
  }
  const number = /^\d{1,9}(?:[.,]\d{1,3})?$/u.test(trimmed) ? Number(trimmed.replace(",", ".")) : 0;
  const amount = thousandth(number / factor);
  return amount > 0 && amount <= most ? { text, amount, bad: false } : { text, amount: null, bad: true };
}

export function checkTargets(typed: TypedTargets, saved: TargetsView, unit: EnergyUnit, locale: string): Checked {
  const targetBox = (code: TargetNutrient): Box => {
    const inKj = code === "energy_kcal" && unit === "kJ";
    return boxOf(typed[code], saved.targets.find((target) => target.code === code)?.amount ?? null, inKj ? KJ_PER_KCAL : 1, inKj ? 0 : 3, MOST, locale);
  };
  const savedLimit = (code: LimitCode): number | null => saved.limits.find((limit) => limit.code === code)?.amount ?? null;
  const limitBox = (code: LimitCode): Box => boxOf(typed[`limit_${code}`], savedLimit(code), 1, 3, LIMITS[code].unit === "percent_energy" ? 100 : MOST, locale);
  const boxes = { energy_kcal: targetBox("energy_kcal"), protein: targetBox("protein"), carbohydrate: targetBox("carbohydrate"), fat: targetBox("fat") };
  const limits = { salt: limitBox("salt"), saturated_fat: limitBox("saturated_fat"), fat: limitBox("fat"), fibre: limitBox("fibre"), fruit_veg: limitBox("fruit_veg"), sugars: limitBox("sugars") };
  const nearText = typed.near ?? String(saved.on_target_percent);
  const closeText = typed.close ?? String(saved.close_percent);
  const near = percentOf(nearText);
  const close = percentOf(closeText);
  const tooNarrow = near !== null && close !== null && close <= near;
  const bad = near === null || close === null || tooNarrow || TARGET_NUTRIENTS.some((code) => boxes[code].bad) || LimitCode.options.some((code) => limits[code].bad);
  const targets = TARGET_NUTRIENTS.flatMap((code) => {
    const { amount } = boxes[code];
    return amount === null ? [] : [{ code, amount }];
  });
  const sameLimits = LimitCode.options.every((code) => limits[code].amount === savedLimit(code));
  const same =
    sameLimits &&
    near === saved.on_target_percent &&
    close === saved.close_percent &&
    TARGET_NUTRIENTS.every((code) => boxes[code].amount === (saved.targets.find((target) => target.code === code)?.amount ?? null));
  // Limits are sent only when one changed, so that a save of the targets leaves them alone.
  const changedLimits = LimitCode.options.flatMap((code) => {
    const { amount } = limits[code];
    return amount === null ? [] : [{ code, amount }];
  });
  return {
    boxes,
    near: { text: nearText, value: near },
    close: { text: closeText, value: close, tooNarrow },
    limits,
    bad,
    input: bad || same ? null : { targets, on_target_percent: near, close_percent: close, ...(sameLimits ? {} : { limits: changedLimits }) },
  };
}

function AmountBox(props: { label: string; unit: string; text: string; error: string | null; required?: boolean; icon?: "on" | "close"; back?: { label: string; press: () => void } | null; type: (text: string) => void }) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="flex items-center gap-2 text-sm font-medium">
        {props.icon === undefined ? null : <Mark level={props.icon} className="h-5 min-w-5" />}
        {props.required === true ? `${props.label} *` : props.label}
      </label>
      <div className="relative">
        <Input id={id} inputMode="decimal" required={props.required} className={`h-11 text-end md:h-9 ${props.unit.length > 4 ? "pe-28" : "pe-12"}`} value={props.text} aria-invalid={props.error !== null} aria-describedby={props.error === null ? undefined : `${id}-error`} onChange={(event) => { props.type(event.target.value); }} />
        <span className="pointer-events-none absolute end-2.5 top-1/2 -translate-y-1/2 text-sm text-muted-foreground" aria-hidden="true">{props.unit}</span>
      </div>
      {props.error === null ? null : <p id={`${id}-error`} className="text-sm text-destructive">{props.error}</p>}
      {props.back === undefined || props.back === null ? null : (
        <button type="button" className="min-h-11 self-start text-sm underline underline-offset-2 md:min-h-0" onClick={props.back.press}>{props.back.label}</button>
      )}
    </div>
  );
}

export function TargetFields(props: { t: NutritionMessages; locale: string; unit: EnergyUnit; guideline: TargetsView["guideline"]; checked: Checked; type: (field: TargetField, text: string) => void }) {
  const { t, locale, unit, checked } = props;
  const unitOf = (code: TargetNutrient) => (code === "energy_kcal" ? unit : "g");
  const near = checked.near.value;
  const close = checked.close.value;
  const percentsOk = near !== null && close !== null && !checked.close.tooNarrow;
  const range = (code: TargetNutrient, amount: number, percent: number) =>
    formatNutrient({ min: (amount * (100 - percent)) / 100, max: (amount * (100 + percent)) / 100 }, code === "energy_kcal" ? unit : "g", locale);
  const filled = TARGET_NUTRIENTS.flatMap((code) => {
    const { amount } = checked.boxes[code];
    return amount === null ? [] : [{ code, amount }];
  });
  return (
    <>
      <div className="flex flex-col gap-3 border-t pt-3">
        <h3 className="text-sm font-semibold">{t("targets_title")}</h3>
        <div className="grid gap-3 sm:grid-cols-2">
          {TARGET_NUTRIENTS.map((code) => (
            <AmountBox key={code} label={t(`target_${code}`)} unit={unitOf(code)} text={checked.boxes[code].text} error={checked.boxes[code].bad ? t("target_invalid") : null} type={(text) => { props.type(code, text); }} />
          ))}
        </div>
        <p className="text-sm text-muted-foreground">{t("targets_hint")}</p>
      </div>
      <div className="flex flex-col gap-3 border-t pt-3">
        <div className="flex flex-col gap-0.5">
          <h3 className="text-sm font-semibold">{t("close_title")}</h3>
          <p className="text-sm text-muted-foreground">{t("close_hint")}</p>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <AmountBox label={t("close_green")} unit="%" icon="on" required text={checked.near.text} error={near === null ? t("percent_invalid") : null} type={(text) => { props.type("near", text); }} />
          <AmountBox
            label={t("close_yellow")}
            unit="%"
            icon="close"
            required
            text={checked.close.text}
            error={close === null ? t("percent_invalid") : checked.close.tooNarrow && near !== null ? t("percent_order", { near }) : null}
            type={(text) => { props.type("close", text); }}
          />
        </div>
        <p className="flex items-center gap-2 text-sm">
          <Mark level="off" className="h-5 min-w-5" />
          {percentsOk ? t("close_red", { close }) : t("close_red_unknown")}
        </p>
        {!percentsOk || filled.length === 0 ? null : (
          <table className="w-full text-sm tabular-nums">
            <caption className="pb-1 text-start text-muted-foreground">{t("ranges_caption")}</caption>
            <thead>
              <tr>
                <th scope="col" className="py-1 text-start font-medium">{t("ranges_target")}</th>
                <th scope="col" className="py-1 ps-2 text-end font-medium">{t("ranges_green")}</th>
                <th scope="col" className="py-1 ps-2 text-end font-medium">{t("ranges_yellow")}</th>
              </tr>
            </thead>
            <tbody>
              {filled.map(({ code, amount }) => (
                <tr key={code} className="border-t">
                  <th scope="row" className="py-1.5 text-start font-normal">{t(`target_name_${code}`)}</th>
                  <td className="py-1.5 ps-2 text-end">{range(code, amount, near)}</td>
                  <td className="py-1.5 ps-2 text-end">{range(code, amount, close)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      <details className="border-t pt-3">
        <summary className="min-h-11 cursor-pointer text-sm font-semibold md:min-h-0">{t("limits_title")}</summary>
        <div className="flex flex-col gap-3 pt-3">
          <p className="text-sm text-muted-foreground">{t("limits_hint")}</p>
          <div className="grid gap-3 sm:grid-cols-2">
            {LimitCode.options.map((code) => {
              const box = checked.limits[code];
              const unitText = LIMITS[code].unit === "percent_energy" ? t("unit_percent_energy") : "g";
              const usual = props.guideline.find((limit) => limit.code === code)?.amount;
              const shown = usual === undefined ? null : new Intl.NumberFormat(locale, { useGrouping: false }).format(usual);
              return (
                <AmountBox
                  key={code}
                  label={t(`limit_${code}`)}
                  unit={unitText}
                  text={box.text}
                  error={box.bad ? t("target_invalid") : null}
                  back={shown === null || box.amount === usual ? null : { label: LIMITS[code].unit === "percent_energy" ? t("limit_back_percent", { amount: shown }) : t("limit_back", { amount: shown }), press: () => { props.type(`limit_${code}`, shown); } }}
                  type={(text) => { props.type(`limit_${code}`, text); }}
                />
              );
            })}
          </div>
        </div>
      </details>
    </>
  );
}
