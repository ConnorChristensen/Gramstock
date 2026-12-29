// The host's workflows (ERD section 12): actions that span modules, as repeat-safe steps retried forward. All
// workflow code lives here. So far: cooking and eating (F8), undoing
// them (F8a), planning and removing a meal from a template (F14), saving a day that has ended (F10) and correcting
// one (F10a).
//
// Each run is a row of `host_workflow_run` holding what was asked, so that a run cut short is finished at the
// next start with nothing but the database. A step may run again after it succeeded: every step is repeat-safe by
// the cook's ID, the meal's own, its `eaten_id` or the day's date, and a correction by changing nothing twice. Everything that can refuse is checked before a run is saved, or by its
// first step, and then nothing is written and the row is dropped. One run goes back instead: a meal from a template
// that the plan refuses at the last (its day has passed meanwhile) has its recipe deleted again.
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { CookNutrition } from "@gramstock/nutrition-contract/inputs";
import type { NutritionModule } from "@gramstock/nutrition/nutrition";
import { PlannerFailure } from "@gramstock/planner-contract/errors";
import { AddBowlInput, EatInput, EatPlanInput } from "@gramstock/planner-contract/meal-workflows";
import type { EatPlan, MealWorkflows } from "@gramstock/planner-contract/meal-workflows";
import { AddEntryInput, CorrectEntryInput, SettledPortion, SkipInput } from "@gramstock/planner-contract/inputs";
import type { PlannerModule } from "@gramstock/planner/planner";
import type { CookWorkflows } from "@gramstock/recipes-contract/cook-workflows";
import { RecipesFailure } from "@gramstock/recipes-contract/errors";
import { BowlRecipe, CookRequest, CookTakes, LogMealRequest } from "@gramstock/recipes-contract/inputs";
import type { CookCommand } from "@gramstock/recipes-contract/inputs";
import type { RecipesModule } from "@gramstock/recipes/recipes";
import { StockFailure } from "@gramstock/stock-contract/errors";
import type { ApplyDeductionsInput } from "@gramstock/stock-contract/inputs";
import type { StockModule } from "@gramstock/stock/stock";
import { Millilitres } from "@gramstock/shared/amounts/millilitre";
import { toNumber } from "@gramstock/shared/amounts/shared";
import { addDays, LocalDate, localDateOf, Timestamp, timestampFromMillis } from "@gramstock/shared/dates";
import { CookId, newId, PackageId, PersonId, PlanEntryId, RecipeId } from "@gramstock/shared/ids";
import type { FoodId, MealSlotId } from "@gramstock/shared/ids";
import { hasPermission, RequestContext } from "@gramstock/shared/request-context";
import { createSerializer } from "@gramstock/shared/serializer";
import type { Serializer } from "@gramstock/shared/serializer";
import { uuidv7 } from "@gramstock/shared/uuid";
import type { HostDatabase } from "./database.ts";
import { hostWorkflowRun } from "./schema.ts";

/** The longest wait between two tries of a run that keeps failing. */
const MAX_BACKOFF_MS = 3_600_000;
/** F15: how many days before today a meal can still be logged for. */
const DAYS_BACK = 6;

/**
 * `settled` are the meal's automatic portions (F3) and `nutrition` the batch's values (E4), both as they were before
 * stock changed. `nutrition` is left out without the module, and by runs saved before it was kept, as `takes` is.
 */
// A run saved before `takes` was kept says them in its request, which has no `used`.
const SavedCookRequest = CookRequest.extend({ used: CookRequest.shape.used.default([]), deductions: CookTakes.shape.deductions.optional(), shortfalls: CookTakes.shape.shortfalls.optional() });
const CookRunInput = z.object({ context: RequestContext, request: SavedCookRequest, cooked_at: Timestamp, settled: z.array(SettledPortion).default([]), nutrition: CookNutrition.optional(), takes: CookTakes.optional() });
/** `added` is the meal the cook put on the plan itself (F15), which undoing it takes off again. */
/** `own` is the recipe that logging made for this cook, which goes unless its meal stays on the plan (F15). */
const UndoRunInput = z.object({ context: RequestContext, added: PlanEntryId.nullable().default(null), own: RecipeId.nullable().default(null) });
/** `date` is the meal's day, which the dish's name carries: that of the plan, or today when nothing goes on it. */
const LogMealRunInput = z.object({ context: RequestContext, request: LogMealRequest, date: LocalDate.optional() });
/** What stock is asked to take for a meal, worked out before the run is saved. */
const EatRunInput = z.object({ context: RequestContext, entry_id: PlanEntryId, request: z.object({ without: z.array(PackageId), past_date_ok: z.array(PackageId) }), deductions: z.custom<ApplyDeductionsInput["deductions"]>(), shortfalls: z.custom<ApplyDeductionsInput["shortfalls"]>() });
const UndoEatRunInput = z.object({ context: RequestContext, entry_id: PlanEntryId });

/** The bowl's recipe, and the shelf life its dish starts with, as they were when it was asked for. */
const AddBowlRunInput = z.object({ context: RequestContext, request: AddBowlInput, bowl: BowlRecipe });
const RemoveBowlRunInput = z.object({ context: RequestContext, recipe_id: RecipeId });
const DayEndRunInput = z.object({ context: RequestContext });

/** F10a: one change to a day gone by. */
const Correction = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("add"), input: AddEntryInput }),
  z.object({ kind: z.literal("correct"), input: CorrectEntryInput }),
  z.object({ kind: z.literal("remove"), id: PlanEntryId }),
  z.object({ kind: z.literal("skip"), input: SkipInput }),
  z.object({ kind: z.literal("unskip"), input: SkipInput }),
]);
type Correction = z.input<typeof Correction>;
/**
 * `reskipped` are those whose skips of the day this changes, and `bowl` the recipe a removed meal from a template had,
 * both as they were before anything was written.
 */
const CorrectDayRunInput = z.object({ context: RequestContext, change: Correction, reskipped: z.array(PersonId).default([]), bowl: RecipeId.nullable().default(null) });

type Kind = Run["kind"];
type Step = "deduct" | "record" | "nutrition" | "leftovers" | "plan" | "restore" | "unplan" | "unadd" | "mark_undone" | "make" | "cook" | "unmake" | "settle" | "snapshot" | "forget_cooks" | "correct" | "edit";
type Run = typeof hostWorkflowRun.$inferSelect;

export interface WorkflowDependencies {
  readonly db: HostDatabase;
  /** The connection's: a module's transaction awaits between statements, so the host's writes queue behind it. */
  readonly serialize: Serializer;
  readonly recipes: RecipesModule;
  /** Left out without the stock module: a cook is then only recorded. */
  readonly stock?: StockModule | undefined;
  /** Left out without the planner: there are no meals to mark. */
  readonly planner?: PlannerModule | undefined;
  /** Left out without the nutrition module: a batch then keeps no values. */
  readonly nutrition?: NutritionModule | undefined;
  readonly now?: () => number;
  /** Tests stop the host here: after a run is saved, after a step's work, and after the step is noted as done. */
  readonly checkpoint?: ((at: string) => void) | undefined;
}

export interface Workflows extends CookWorkflows, MealWorkflows {
  /** Finishes unfinished runs: all of them at start, later only those whose wait is over. */
  resume(which: "all" | "due"): Promise<void>;
  /**
   * F10: saves every day that has ended in the household's time zone and isn't saved, oldest first, stopping at one
   * that fails. Does nothing without the planner and nutrition.
   */
  saveDays(context: RequestContext): Promise<void>;
}

export function createWorkflows({ db, serialize, recipes, stock, planner, nutrition: figures, now = Date.now, checkpoint = () => undefined }: WorkflowDependencies): Workflows {
  /** One run at a time: two of them can't both find no run for a cook. */
  const oneRun = createSerializer();

  /** One statement on the host's table, in its turn. */
  const query = <Result>(statement: () => Result): Promise<Result> => serialize(() => Promise.resolve(statement()));

  const find = (kind: Kind, subject: CookId | PlanEntryId | LocalDate) =>
    query(() => db.select().from(hostWorkflowRun).where(and(eq(hostWorkflowRun.kind, kind), eq(hostWorkflowRun.subject_id, subject))).get());

  const unfinished = () => query(() => db.select().from(hostWorkflowRun).where(eq(hostWorkflowRun.status, "running")).all());

  async function start(kind: Kind, subject: CookId | PlanEntryId | LocalDate, input: unknown): Promise<Run> {
    const stamp = timestampFromMillis(now());
    const run: Run = { id: uuidv7(), kind, subject_id: subject, input, steps_done: [], status: "running", attempts: 0, last_error: null, next_attempt_at: null, created_at: stamp, updated_at: stamp };
    await query(() => db.insert(hostWorkflowRun).values(run).run());
    checkpoint("saved");
    return run;
  }

  async function save(id: string, changes: Partial<Run>): Promise<void> {
    await query(() => db.update(hostWorkflowRun).set({ ...changes, updated_at: timestampFromMillis(now()) }).where(eq(hostWorkflowRun.id, id)).run());
  }

  const drop = (run: Run) => query(() => db.delete(hostWorkflowRun).where(eq(hostWorkflowRun.id, run.id)).run());

  /**
   * Runs the steps not yet noted as done. The first may be refused by its module: it has then written nothing, so the run
   * is dropped and the caller told why. Any other failure leaves the run to be tried again.
   */
  async function finish(run: Run, steps: readonly (readonly [Step, () => Promise<unknown>])[], refused: (error: unknown) => Error | null = (error) => (error instanceof StockFailure ? new RecipesFailure({ code: "stock_refused", refusal: error.error }) : null)): Promise<void> {
    const done = [...run.steps_done];
    try {
      for (const [index, [name, work]] of steps.entries()) {
        if (done.includes(name)) {
          continue;
        }
        try {
          await work();
        } catch (error) {
          const refusal = index === 0 ? refused(error) : null;
          if (refusal !== null) {
            await drop(run);
            throw refusal;
          }
          throw error;
        }
        checkpoint(`${name}: worked`);
        done.push(name);
        await save(run.id, { steps_done: done });
        checkpoint(`${name}: noted`);
      }
      await save(run.id, { status: "done", last_error: null, next_attempt_at: null });
    } catch (error) {
      // A dropped run has no row left, and this changes nothing.
      const attempts = run.attempts + 1;
      const wait = Math.min(2 ** attempts * 1000, MAX_BACKOFF_MS);
      await save(run.id, { attempts, last_error: String(error), next_attempt_at: timestampFromMillis(now() + wait) });
      throw error;
    }
  }

  async function runCook(run: Run): Promise<void> {
    const { context, request, cooked_at, settled, nutrition, takes } = CookRunInput.parse(run.input);
    const { id: cook_id, recipe_id, made_g, eaten_g, meal, leftovers, save_finished_weight, past_date_ok } = request;
    const { deductions = [], shortfalls = [] } = takes ?? request;
    await finish(run, [
      ["deduct", async () => stock?.applyDeductions(context, { cook_id, deductions, past_date_ok, shortfalls })],
      ["record", () => recipes.recordCook(context, { id: cook_id, recipe_id, made_g, save_finished_weight, cooked_at })],
      ["nutrition", async () => (nutrition === undefined ? undefined : figures?.saveCook(context, { cook_id, nutrition }))],
      [
        "leftovers",
        async () => {
          if (stock === undefined || leftovers === null) {
            return;
          }
          const { recipe } = await recipes.getRecipe(context, { id: recipe_id });
          // In thousandths, so that 1000.3 less 0.1 is exactly 1000.2.
          const amount = (Math.round(made_g * 1000) - Math.round(eaten_g * 1000)) / 1000;
          await stock.addPackages(context, {
            ids: [leftovers.package_id],
            product_id: recipe.output_food_id,
            amount,
            date: leftovers.date,
            frozen: leftovers.frozen,
            added_via: "cook",
            cook_id,
            date_is_default: leftovers.date_is_default,
          });
        },
      ],
      [
        "plan",
        async () => {
          if (meal === null || planner === undefined) {
            return;
          }
          if (meal.add !== null) {
            await addCooked(context, meal, meal.add, recipe_id);
          }
          await planner.markCooked(context, { entry_id: meal.entry_id, eaten: meal.eaten, plates_weighed: meal.plates_weighed, cook_id, recipe_id, settled });
        },
      ],
      ["correct", async () => (meal === null ? undefined : correctDay(context, meal.entry_id))],
    ]);
  }

  /** F15: the meal a cook puts on the plan. The same again changes nothing. */
  async function addCooked(context: RequestContext, meal: NonNullable<CookCommand["meal"]>, place: { readonly date: LocalDate; readonly slot_id: MealSlotId }, recipe_id: RecipeId): Promise<void> {
    const portions = meal.eaten.map((row) => ({ ...row, origin: "manual" as const }));
    const input = { id: meal.entry_id, ...place, what: { kind: "cook" as const, recipe_id }, portions };
    try {
      await plannerOf().addEntry(context, input);
    } catch (error) {
      if (!(error instanceof PlannerFailure) || error.error.code !== "day_past") {
        throw error;
      }
      // F15, F10a: a day gone by takes it as a correction. That is also so of a day that ended before the run got here.
      await plannerOf().addPastEntry(context, input);
    }
  }

  /** Takes off the plan a meal that an undone cook put there, unless others are planned from its batch. */
  async function removeAdded(context: RequestContext, entry_id: PlanEntryId): Promise<void> {
    const date = await plannerOf().mealDay(context, { id: entry_id });
    if (date === null) {
      return;
    }
    const gone = date < today(context);
    try {
      await (gone ? plannerOf().removePastEntry(context, { id: entry_id }) : plannerOf().removeEntry(context, { id: entry_id }));
    } catch (error) {
      if (error instanceof PlannerFailure && (error.error.code === "batch_in_use" || error.error.code === "entry_done")) {
        return;
      }
      throw error;
    }
    if (gone && figures !== undefined) {
      const { skipped } = await plannerOf().dayToSave(context, { date });
      await figures.correctSnapshot(context, { date, entries: [], removed: [entry_id], skipped });
    }
  }

  async function runUndo(run: Run): Promise<void> {
    const { context, added, own } = UndoRunInput.parse(run.input);
    const cook_id = CookId.parse(run.subject_id);
    await finish(run, [
      ["restore", async () => stock?.undoCook(context, { cook_id })],
      ["unplan", async () => planner?.unmarkCooked(context, { cook_id })],
      ["unadd", async () => (added === null || planner === undefined ? undefined : removeAdded(context, added))],
      [
        "unmake",
        async () => {
          // A meal that was kept, as others eat from it, keeps its recipe.
          const kept = added !== null && planner !== undefined && (await planner.mealDay(context, { id: added })) !== null;
          if (own !== null && !kept) {
            await recipes.archiveMealRecipe(context, { id: own });
          }
        },
      ],
      ["nutrition", async () => figures?.removeCook(context, { cook_id })],
      ["mark_undone", () => recipes.markCookUndone(context, { cook_id })],
    ]);
  }

  /** What stock refused to take or put back for a meal, as the planner says it. */
  function mealRefusal(error: unknown): Error | null {
    if (!(error instanceof StockFailure)) {
      return null;
    }
    const refusal = error.error;
    if (refusal.code === "package_past_date") {
      return new PlannerFailure({ code: "past_date", product_id: refusal.product_id });
    }
    if (refusal.code === "cook_package_removed") {
      return new PlannerFailure({ code: "undo_blocked", product_id: refusal.product_id });
    }
    const changed = refusal.code === "package_removed" || refusal.code === "package_changed_since_read" || refusal.code === "deduction_exceeds_package";
    return changed ? new PlannerFailure({ code: "stock_changed" }) : new StockFailure(refusal);
  }

  async function runEat(run: Run): Promise<void> {
    const { context, entry_id, request, deductions, shortfalls } = EatRunInput.parse(run.input);
    const eaten_id = CookId.parse(run.subject_id);
    await finish(
      run,
      [
        ["deduct", async () => stock?.applyDeductions(context, { cook_id: eaten_id, deductions, shortfalls, past_date_ok: request.past_date_ok })],
        ["plan", async () => planner?.markEaten(context, { entry_id, eaten_id })],
        ["correct", async () => correctDay(context, entry_id)],
      ],
      mealRefusal,
    );
  }

  async function runUndoEat(run: Run): Promise<void> {
    const { context, entry_id } = UndoEatRunInput.parse(run.input);
    const eaten_id = CookId.parse(run.subject_id);
    await finish(
      run,
      [
        ["restore", async () => stock?.undoCook(context, { cook_id: eaten_id })],
        ["plan", async () => planner?.unmarkEaten(context, { entry_id, eaten_id })],
      ],
      mealRefusal,
    );
  }

  /** What recipes refused of a bowl, as the planner says it. */
  function bowlRefusal(error: unknown): Error | null {
    return error instanceof RecipesFailure ? new PlannerFailure({ code: "recipes_refused", refusal: error.error }) : null;
  }

  async function runAddBowl(run: Run): Promise<void> {
    const { context, request, bowl } = AddBowlRunInput.parse(run.input);
    await finish(
      run,
      [
        ["make", () => recipes.createBowl(context, bowl)],
        [
          "plan",
          async () => {
            const { id, date, slot_id, people, portions } = request;
            try {
              await plannerOf().addEntry(context, { id, date, slot_id, what: { kind: "cook", recipe_id: bowl.recipe_id }, portions: people.map((person_id) => portions.find((row) => row.person_id === person_id) ?? { person_id, grams: bowl.portion_g, origin: "default" }) });
            } catch (error) {
              // Trying again can't help: without its meal the recipe goes too.
              if (error instanceof PlannerFailure) {
                await recipes.archiveMealRecipe(context, { id: bowl.recipe_id });
                await drop(run);
              }
              throw error;
            }
          },
        ],
      ],
      bowlRefusal,
    );
  }

  async function runRemoveBowl(run: Run): Promise<void> {
    const { context, recipe_id } = RemoveBowlRunInput.parse(run.input);
    await finish(
      run,
      [
        ["unplan", () => plannerOf().removeEntry(context, { id: PlanEntryId.parse(run.subject_id) })],
        ["unmake", () => recipes.archiveMealRecipe(context, { id: recipe_id })],
      ],
      (error) => (error instanceof PlannerFailure ? error : null),
    );
  }

  /** F10: a meal of a saved day that is cooked or eaten now changes who ate it and how much there, and no values. */
  async function correctDay(context: RequestContext, entry_id: PlanEntryId): Promise<void> {
    if (planner === undefined || figures === undefined) {
      return;
    }
    const date = await planner.mealDay(context, { id: entry_id });
    if (date === null) {
      return;
    }
    const { entries, skipped } = await planner.dayToSave(context, { date });
    await figures.correctSnapshot(context, { date, entries: entries.filter((entry) => entry.entry_id === entry_id), skipped });
  }

  /** E4: deletes the values of batches with no leftovers that no meal dated `from` or later is eaten from. */
  async function forgetCooks(context: RequestContext, from: LocalDate): Promise<void> {
    const kept = figures === undefined ? [] : (await figures.listCooks(context)).cook_ids;
    if (kept.length === 0) {
      return;
    }
    const live = new Set(stock === undefined ? [] : await stock.liveCooks(context, { among: kept }));
    // A cook still being saved or undone has no leftovers yet, or not any more.
    const busy = new Set((await unfinished()).flatMap((run) => (run.kind === "cook" || run.kind === "undo_cook" ? [run.subject_id] : [])));
    const gone = kept.filter((id) => !live.has(id) && !busy.has(id));
    const toCome = new Set(await plannerOf().cooksToCome(context, { from, among: gone }));
    for (const cook_id of gone.filter((id) => !toCome.has(id))) {
      await figures?.removeCook(context, { cook_id });
    }
  }

  async function runDayEnd(run: Run): Promise<void> {
    const { context } = DayEndRunInput.parse(run.input);
    const date = LocalDate.parse(run.subject_id);
    await finish(
      run,
      [
        ["settle", () => plannerOf().settleDay(context, { date })],
        ["snapshot", async () => figures?.snapshot(context, { date, ...(await plannerOf().dayToSave(context, { date })) })],
        ["forget_cooks", () => forgetCooks(context, addDays(date, 1))],
      ],
      () => null,
    );
  }

  /** F10a: what the plan's own part of a correction is. */
  async function edit(context: RequestContext, change: z.output<typeof Correction>): Promise<void> {
    const plan = plannerOf();
    switch (change.kind) {
      case "add":
        return plan.addPastEntry(context, change.input);
      case "correct":
        return plan.correctEntry(context, change.input);
      case "remove":
        return plan.removePastEntry(context, { id: change.id });
      case "skip":
        return plan.skipMeal(context, change.input);
      case "unskip":
        return plan.undoSkip(context, change.input);
    }
  }

  /** The plan first, which checks everything, then what was saved of the day. Stock isn't touched. */
  async function runCorrectDay(run: Run): Promise<void> {
    const { context, change, reskipped, bowl } = CorrectDayRunInput.parse(run.input);
    const date = LocalDate.parse(run.subject_id);
    await finish(
      run,
      [
        ["edit", () => edit(context, change)],
        [
          "correct",
          async () => {
            if (figures === undefined) {
              return;
            }
            const { entries, skipped } = await plannerOf().dayToSave(context, { date });
            const changed = change.kind === "add" || change.kind === "correct" ? PlanEntryId.parse(change.input.id) : null;
            await figures.correctSnapshot(context, { date, entries: entries.filter((entry) => entry.entry_id === changed), removed: change.kind === "remove" ? [change.id] : [], skipped, reskipped });
          },
        ],
        ["unmake", async () => (bowl === null ? undefined : recipes.archiveMealRecipe(context, { id: bowl }))],
      ],
      (error) => (error instanceof PlannerFailure ? error : null),
    );
  }

  /** Who skips each slot of a day. */
  async function skippersOf(context: RequestContext, date: LocalDate, slot: MealSlotId): Promise<ReadonlySet<PersonId>> {
    const week = await plannerOf().getWeek(context, { date });
    return new Set(week.skips.filter((skip) => skip.date === date && skip.slot_id === slot).map((skip) => skip.person_id));
  }

  /**
   * F10a: runs a correction of a day. One of that day that was cut short is finished first, so that a day has one run
   * at a time.
   */
  async function correct(context: RequestContext, date: LocalDate, change: Correction, more: { reskipped?: readonly PersonId[]; bowl?: RecipeId | null } = {}): Promise<void> {
    const needed = figures === undefined ? (["planner:write"] as const) : (["planner:write", "nutrition:write"] as const);
    const lacking = needed.find((permission) => !hasPermission(context, permission));
    if (lacking !== undefined) {
      throw new PlannerFailure({ code: "permission_denied", permission: lacking });
    }
    const before = await find("correct_day", date);
    if (before !== undefined) {
      if (before.status !== "done") {
        await runCorrectDay(before);
      }
      await drop(before);
    }
    await runCorrectDay(await start("correct_day", date, CorrectDayRunInput.parse({ context, change, ...more })));
  }

  const today = (context: RequestContext): LocalDate => localDateOf(timestampFromMillis(now()), context.time_zone);

  /** F2a: a skip, or one taken away. Only that of a day gone by changes more than the plan. */
  async function skipping(context: RequestContext, kind: "skip" | "unskip", raw: z.input<typeof SkipInput>): Promise<void> {
    const input = SkipInput.safeParse(raw);
    if (!input.success || input.data.date >= today(context)) {
      // The planner says what is wrong with an input.
      await (kind === "skip" ? plannerOf().skipMeal(context, raw) : plannerOf().undoSkip(context, raw));
      return;
    }
    const { date, slot_id, people } = input.data;
    const skippers = await skippersOf(context, date, slot_id);
    await correct(context, date, { kind, input: raw }, { reskipped: people.filter((person) => skippers.has(person) === (kind === "unskip")) });
  }

  const runners: Record<Kind, (run: Run) => Promise<void>> = { cook: runCook, undo_cook: runUndo, eat: runEat, undo_eat: runUndoEat, add_bowl: runAddBowl, remove_bowl: runRemoveBowl, log_meal: runLogMeal, day_end_snapshot: runDayEnd, correct_day: runCorrectDay };

  function plannerOf(): PlannerModule {
    if (planner === undefined) {
      throw new Error("there are meals only with the planner");
    }
    return planner;
  }

  /** The draw of a meal's food: the packages, as stock would take them now, and what they don't cover. */
  async function drawOf(context: RequestContext, food: { food_id: FoodId; amount: number }, without: readonly PackageId[]) {
    const plan = stock === undefined || food.amount === 0 ? { foods: [] } : await stock.planDeductions(context, { lines: [food], without: [...without] });
    return plan.foods.flatMap((planned) => (planned.status === "stocked" ? [planned] : []));
  }

  /** A cook of a planned meal, refused before anything is written if the plan can't take it; its automatic portions. */
  async function checkMeal(context: RequestContext, request: CookCommand): Promise<SettledPortion[]> {
    const { meal } = request;
    if (meal === null) {
      return [];
    }
    // In thousandths, so that the sum is exact.
    if (meal.eaten.reduce((sum, row) => sum + Math.round(row.grams * 1000), 0) !== Math.round(request.eaten_g * 1000)) {
      throw new RecipesFailure({ code: "invalid_input", field: "eaten_g", reason: "not_the_sum" });
    }
    // Another cook of the same meal that is still being saved hasn't marked it yet.
    const other = (await unfinished()).find((run) => run.kind === "cook" && CookRunInput.parse(run.input).request.meal?.entry_id === meal.entry_id);
    if (other !== undefined) {
      throw new RecipesFailure({ code: "cook_unfinished", cook_id: CookId.parse(other.subject_id) });
    }
    try {
      if (meal.add === null) {
        return await plannerOf().checkCooked(context, { entry_id: meal.entry_id, eaten: meal.eaten, plates_weighed: meal.plates_weighed, cook_id: request.id, recipe_id: request.recipe_id });
      }
      if ((await plannerOf().mealDay(context, { id: meal.entry_id })) !== null) {
        throw new RecipesFailure({ code: "meal_refused", reason: "entry_exists" });
      }
      if (meal.eaten.some((row) => row.grams <= 0)) {
        throw new RecipesFailure({ code: "invalid_input", field: "meal.eaten", reason: "not_above_zero" });
      }
      const place = { ...meal.add, people: meal.eaten.map((row) => row.person_id) };
      if (place.date >= today(context)) {
        await plannerOf().checkPlace(context, place);
        return [];
      }
      // F15: an earlier day, which is corrected (F10a), so what that takes is refused before anything is written.
      if (place.date < addDays(today(context), -DAYS_BACK)) {
        throw new RecipesFailure({ code: "meal_refused", reason: "day_too_old" });
      }
      if (figures !== undefined && !hasPermission(context, "nutrition:write")) {
        throw new RecipesFailure({ code: "permission_denied", permission: "nutrition:write" });
      }
      await plannerOf().checkPastPlace(context, place);
      return [];
    } catch (error) {
      if (error instanceof PlannerFailure) {
        const { code } = error.error;
        if (code === "entry_not_found" || code === "entry_done" || code === "wrong_meal" || code === "person_not_found" || code === "slot_not_found" || code === "day_past") {
          throw new RecipesFailure({ code: "meal_refused", reason: code });
        }
        if (code === "invalid_input") {
          throw new RecipesFailure({ code: "invalid_input", field: error.error.field, reason: error.error.reason });
        }
      }
      throw error;
    }
  }

  /** The same request again, whatever it was sent with: the same cook. */
  function isSame(run: Run, request: CookCommand): boolean {
    return JSON.stringify(CookRunInput.parse(run.input).request) === JSON.stringify(request);
  }

  /** F8: a cook from start to end, or what is left of one. */
  async function cookOnce(context: RequestContext, request: CookCommand) {
    let run = await find("cook", request.id);
    if (run === undefined) {
      const takes = await recipes.checkCook(context, request);
      const settled = await checkMeal(context, request);
      // E4: saved with the run, so that a retry keeps what was so before stock changed.
      const used = { lines: request.used.map(({ food_id, amount }) => ({ food_id, amount })), made_g: request.made_g };
      const nutrition = await figures?.prepareCook(context, { recipe_id: request.recipe_id, finished_weight_g: request.save_finished_weight ? request.made_g : null, used });
      run = await start("cook", request.id, CookRunInput.parse({ context, request, cooked_at: timestampFromMillis(now()), settled, nutrition, takes }));
    } else if (!isSame(run, request)) {
      throw new RecipesFailure({ code: "id_in_use", id: request.id });
    }
    if (run.status !== "done") {
      await runCook(run);
    }
    return recipes.getCook(context, { cook_id: request.id });
  }

  /** F15: makes the meal's own recipe, then cooks it. A cook that is refused leaves neither. */
  async function runLogMeal(run: Run): Promise<void> {
    const { context, request, date = request.meal?.add.date ?? today(context) } = LogMealRunInput.parse(run.input);
    const { recipe_id, output_food_id, name, template_id, used, ...rest } = request;
    const cook = CookRequest.parse({ ...rest, recipe_id, used: used.map((line) => ({ for_food: line.food_id, ...line })) });
    await finish(
      run,
      [
        ["make", () => recipes.createMealRecipe(context, { recipe_id, output_food_id, name, template_id, date, ingredients: used })],
        [
          "cook",
          async () => {
            try {
              await cookOnce(context, cook);
            } catch (error) {
              // Refused, nothing of the cook was kept. Anything else leaves both runs to be tried again.
              if (error instanceof RecipesFailure && (await find("cook", cook.id)) === undefined) {
                await recipes.archiveMealRecipe(context, { id: recipe_id });
                await drop(run);
              }
              throw error;
            }
          },
        ],
      ],
      (error) => (error instanceof RecipesFailure ? error : null),
    );
  }

  return {
    cook: (context, input) => oneRun(() => cookOnce(context, CookRequest.parse(input))),

    logMeal: (context, input) =>
      oneRun(async () => {
        const request = LogMealRequest.parse(input);
        let run = await find("log_meal", request.id);
        if (run !== undefined && JSON.stringify(LogMealRunInput.parse(run.input).request) !== JSON.stringify(request)) {
          throw new RecipesFailure({ code: "id_in_use", id: request.id });
        }
        if (run === undefined) {
          // A meal that only has a name is found again on the plan, and a meal can't go on one that isn't there.
          if (planner === undefined && (request.template_id === null || request.meal !== null)) {
            throw new RecipesFailure({ code: "invalid_input", field: "meal", reason: "no_planner" });
          }
          if ((await find("cook", request.id)) !== undefined) {
            throw new RecipesFailure({ code: "id_in_use", id: request.id });
          }
          run = await start("log_meal", request.id, { context, request, date: request.meal?.add.date ?? today(context) });
        }
        if (run.status !== "done") {
          await runLogMeal(run);
        }
        return recipes.getCook(context, { cook_id: request.id });
      }),

    undo: (context, { cook_id: raw }) =>
      oneRun(async () => {
        // The last step needs it, and by then stock would already be put back.
        if (!hasPermission(context, "recipes:write")) {
          throw new RecipesFailure({ code: "permission_denied", permission: "recipes:write" });
        }
        if (planner !== undefined && !hasPermission(context, "planner:write")) {
          throw new RecipesFailure({ code: "permission_denied", permission: "planner:write" });
        }
        const cook_id = CookId.parse(raw);
        const cooking = await find("cook", cook_id);
        const cook = await recipes.getCook(context, { cook_id });
        if (cooking !== undefined && cooking.status !== "done") {
          throw new RecipesFailure({ code: "cook_unfinished", cook_id });
        }
        const undoing = await find("undo_cook", cook_id);
        if (undoing === undefined && cook.undone_at !== null) {
          return cook;
        }
        const meal = cooking === undefined ? null : CookRunInput.parse(cooking.input).request.meal;
        const added = meal === null || meal.add === null ? null : meal.entry_id;
        const own = (await find("log_meal", cook_id)) === undefined ? null : cook.recipe_id;
        const run = undoing ?? (await start("undo_cook", cook_id, { context, added, own }));
        if (run.status !== "done") {
          await runUndo(run);
        }
        return recipes.getCook(context, { cook_id });
      }),

    planEat: async (context, raw): Promise<EatPlan> => {
      const { id, without } = EatPlanInput.parse(raw);
      // Planned under an ID nothing has: a meal already eaten is refused.
      const food = await plannerOf().planEaten(context, { entry_id: id, eaten_id: newId(CookId) });
      const foods = food === null ? [] : await drawOf(context, food, without);
      return {
        packages: foods.flatMap((planned) =>
          planned.deductions.map((entry) => ({ package_id: entry.package.id, product_id: entry.package.product_id, amount: toNumber(Millilitres.parse(entry.amount)), past: entry.past, date: entry.package.date, date_origin: entry.package.date_origin })),
        ),
      };
    },

    eat: (context, raw) =>
      oneRun(async () => {
        const { id: entry_id, eaten_id, without, past_date_ok } = EatInput.parse(raw);
        let run = await find("eat", eaten_id);
        if (run !== undefined && EatRunInput.parse(run.input).entry_id !== entry_id) {
          throw new PlannerFailure({ code: "wrong_meal", entry_id });
        }
        if (run === undefined) {
          const food = await plannerOf().planEaten(context, { entry_id, eaten_id });
          if (food === null) {
            return;
          }
          if ((await unfinished()).some((other) => (other.kind === "eat" || other.kind === "undo_eat") && EatRunInput.pick({ entry_id: true }).parse(other.input).entry_id === entry_id)) {
            throw new PlannerFailure({ code: "meal_unfinished", entry_id });
          }
          const foods = await drawOf(context, food, without);
          const packages = foods.flatMap((planned) => planned.deductions);
          const unasked = packages.find((entry) => entry.past !== null && !past_date_ok.includes(entry.package.id));
          if (unasked !== undefined) {
            throw new PlannerFailure({ code: "past_date", product_id: unasked.package.product_id });
          }
          run = await start("eat", eaten_id, {
            context,
            entry_id,
            request: { without, past_date_ok },
            deductions: packages.map((entry) => ({ package_id: entry.package.id, amount: toNumber(Millilitres.parse(entry.amount)), expected_updated_at: entry.package.updated_at })),
            shortfalls: foods.flatMap((planned) => (planned.short === 0 ? [] : [{ food_id: planned.food_id, amount: toNumber(Millilitres.parse(planned.short)) }])),
          });
        }
        if (run.status !== "done") {
          await runEat(run);
        }
      }),

    checkUndoEat: async (context, { id }) => {
      const eaten_id = await plannerOf().eatenAs(context, { id });
      const blocked = eaten_id === null || stock === undefined ? null : await stock.checkUndoCook(context, { cook_id: eaten_id });
      return { blocked: blocked?.code === "cook_package_removed" ? { product_id: blocked.product_id } : null };
    },

    undoEat: (context, { id: entry_id }) =>
      oneRun(async () => {
        // The last step needs it, and by then stock would already be put back.
        if (!hasPermission(context, "planner:write")) {
          throw new PlannerFailure({ code: "permission_denied", permission: "planner:write" });
        }
        const eaten_id = await plannerOf().eatenAs(context, { id: entry_id });
        if (eaten_id === null) {
          return;
        }
        // An unfinished "eat" would mark the meal again after this.
        const eating = await find("eat", eaten_id);
        if (eating !== undefined && eating.status !== "done") {
          throw new PlannerFailure({ code: "meal_unfinished", entry_id });
        }
        const run = (await find("undo_eat", eaten_id)) ?? (await start("undo_eat", eaten_id, { context, entry_id }));
        if (run.status !== "done") {
          await runUndoEat(run);
        }
      }),

    addBowl: (context, raw) =>
      oneRun(async () => {
        const request = AddBowlInput.parse(raw);
        const { id, date, slot_id, people, portions: _, ...bowl } = request;
        let run = await find("add_bowl", id);
        if (run !== undefined && JSON.stringify(AddBowlRunInput.parse(run.input).request) !== JSON.stringify(request)) {
          throw new PlannerFailure({ code: "id_in_use", id });
        }
        if (run === undefined) {
          await plannerOf().checkPlace(context, { date, slot_id, people });
          if ((await plannerOf().recipeToCook(context, { id })) !== null) {
            throw new PlannerFailure({ code: "id_in_use", id });
          }
          let made: BowlRecipe;
          try {
            made = await recipes.prepareBowl(context, { ...bowl, date, people: people.length });
          } catch (error) {
            throw bowlRefusal(error) ?? error;
          }
          run = await start("add_bowl", id, { context, request, bowl: made });
        }
        if (run.status !== "done") {
          await runAddBowl(run);
        }
      }),

    removeMeal: (context, { id: raw }) =>
      oneRun(async () => {
        const id = PlanEntryId.parse(raw);
        const adding = await find("add_bowl", id);
        // An unfinished one would add the meal again after this.
        if (adding !== undefined && adding.status !== "done") {
          throw new PlannerFailure({ code: "meal_unfinished", entry_id: id });
        }
        let run = await find("remove_bowl", id);
        if (run === undefined) {
          const recipe_id = await plannerOf().recipeToCook(context, { id });
          const cooks = recipe_id === null ? null : (await recipes.getRecipe(context, { id: recipe_id })).recipe;
          if (cooks === null || (cooks.from_template_id === null && !cooks.of_meal)) {
            await plannerOf().removeEntry(context, { id });
            return;
          }
          // The last step needs it, and by then the meal would already be gone.
          if (!hasPermission(context, "recipes:write")) {
            throw new PlannerFailure({ code: "permission_denied", permission: "recipes:write" });
          }
          run = await start("remove_bowl", id, { context, recipe_id: cooks.id });
        }
        if (run.status !== "done") {
          await runRemoveBowl(run);
        }
      }),

    addPastMeal: (context, raw) =>
      oneRun(async () => {
        const input = AddEntryInput.safeParse(raw);
        if (!input.success) {
          return plannerOf().addPastEntry(context, raw);
        }
        const { date, slot_id, portions } = input.data;
        const skippers = await skippersOf(context, date, slot_id);
        await correct(context, date, { kind: "add", input: raw }, { reskipped: portions.map((row) => row.person_id).filter((person) => skippers.has(person)) });
      }),

    correctMeal: (context, raw) =>
      oneRun(async () => {
        const input = CorrectEntryInput.safeParse(raw);
        const date = input.success ? await plannerOf().mealDay(context, { id: input.data.id }) : null;
        const meal = date === null ? undefined : (await plannerOf().getWeek(context, { date })).meals.find((row) => row.id === input.data?.id);
        if (!input.success || meal === undefined) {
          return plannerOf().correctEntry(context, raw);
        }
        const skippers = await skippersOf(context, meal.date, meal.slot_id);
        await correct(context, meal.date, { kind: "correct", input: raw }, { reskipped: input.data.portions.map((row) => row.person_id).filter((person) => skippers.has(person)) });
      }),

    removePastMeal: (context, { id: raw }) =>
      oneRun(async () => {
        const id = PlanEntryId.parse(raw);
        const date = await plannerOf().mealDay(context, { id });
        if (date === null) {
          return;
        }
        const recipe_id = await plannerOf().recipeToCook(context, { id });
        const cooks = recipe_id === null ? null : (await recipes.getRecipe(context, { id: recipe_id })).recipe;
        const bowl = cooks === null || (cooks.from_template_id === null && !cooks.of_meal) ? null : cooks.id;
        // The last step needs it, and by then the meal would already be gone.
        if (bowl !== null && !hasPermission(context, "recipes:write")) {
          throw new PlannerFailure({ code: "permission_denied", permission: "recipes:write" });
        }
        await correct(context, date, { kind: "remove", id }, { bowl });
      }),

    skipMeal: (context, input) => oneRun(() => skipping(context, "skip", input)),
    undoSkip: (context, input) => oneRun(() => skipping(context, "unskip", input)),

    saveDays: (context) =>
      oneRun(async () => {
        if (planner === undefined || figures === undefined) {
          return;
        }
        const at = timestampFromMillis(now());
        const { dates } = await figures.daysToSave(context, { until: addDays(localDateOf(at, context.time_zone), -1) });
        for (const date of dates) {
          let run = await find("day_end_snapshot", date);
          // Days are saved in order: one that is waiting to be tried again holds back the rest.
          if (run?.status === "running" && run.next_attempt_at !== null && run.next_attempt_at > at) {
            return;
          }
          // Run before without saving anything, as when nobody had nutrition on by then.
          if (run?.status === "done") {
            await drop(run);
            run = undefined;
          }
          run ??= await start("day_end_snapshot", date, { context });
          try {
            await runDayEnd(run);
          } catch (error) {
            console.error(`${run.kind} of ${run.subject_id} is not finished:`, error);
            return;
          }
        }
      }),

    resume: (which) =>
      oneRun(async () => {
        const running = await unfinished();
        const at = timestampFromMillis(now());
        for (const run of running.toSorted((a, b) => (a.id < b.id ? -1 : 1))) {
          if (which === "due" && run.next_attempt_at !== null && run.next_attempt_at > at) {
            continue;
          }
          try {
            await runners[run.kind](run);
          } catch (error) {
            // The row has the error and when to try again; the other runs go on.
            console.error(`${run.kind} of ${run.subject_id} is not finished:`, error);
          }
        }
      }),
  };
}
