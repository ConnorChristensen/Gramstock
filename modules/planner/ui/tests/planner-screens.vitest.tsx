// The planner screens in a DOM, against a small in-memory stand-in for the APIs: what they show and what they send.
import { createORPCClient, ORPCError, type ClientContext, type ClientLink } from "@orpc/client";
import type { ContractRouterClient } from "@orpc/contract";
import { createTanstackQueryUtils } from "@orpc/tanstack-query";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { afterEach, expect, test } from "vitest";
import type { catalogContract } from "@gramstock/catalog-contract/routes";
import type { identityContract } from "@gramstock/identity-contract/routes";
import type { plannerContract } from "@gramstock/planner-contract/routes";
import type { recipesContract } from "@gramstock/recipes-contract/routes";
import { PreviewPortionsInput } from "@gramstock/planner-contract/inputs";
import type { PortionPreviewWire } from "@gramstock/planner-contract/wire";
import { LocalDate } from "@gramstock/shared/dates";
import { FoodId, MealSlotId, PersonId } from "@gramstock/shared/ids";
import { PlannerApiProvider, type PlannerApi } from "../src/api.tsx";
import { SlotSharesCard } from "../src/slot-shares-card.tsx";
import { PlanView } from "../src/plan-view.tsx";
import { TodayMeals } from "../src/today-meals.tsx";
import { SlotsCard } from "../src/slots-card.tsx";
import { UsualPortionField } from "../src/usual-portion.tsx";
import { WeekStartCard } from "../src/week-start-card.tsx";

afterEach(cleanup);

const uuid = (number: number) => `01900000-0000-7000-8000-${String(number).padStart(12, "0")}`;
const ALEX = uuid(1);
const SAM = uuid(2);
const DINNER = uuid(3);
const LUNCH = uuid(4);
const CHILI = uuid(5);
const MEAL = uuid(6);
const VERSION = "2026-03-01T09:00:00.000Z";

const person = (id: string, name: string, role: "owner" | "member") => ({ id, user_id: null, display_name: name, colour: "blue", role, archived_at: null, created_at: VERSION, updated_at: VERSION });
const PEOPLE = [person(ALEX, "Test Alex", "owner"), person(SAM, "Test Sam", "member")];
const SLOTS = [
  { id: LUNCH, name: "Test Lunch", position: 0, archived_at: null },
  { id: DINNER, name: "Test Dinner", position: 1, archived_at: null },
];
const label = { name: "Test Chili", brand: null, package_size: null, measure: "g", deleted: false };
const meal = (date: string) => ({ id: MEAL, date, slot_id: DINNER, position: 0, kind: "cook", label, recipe_id: CHILI, dish_id: uuid(7), batch_date: null, food_id: null, extra_g: 100, batch_g: 900, later_g: 300, done: false, portions: [{ person_id: ALEX, grams: 500, origin: "manual" }], missing: [{ food_id: uuid(8), name: "Test Beans" }], updated_at: VERSION });

const BOWL = uuid(30);
const BOWL_RICE = uuid(31);
const BOWL_FOODS = [["Test Rice", 31], ["Test Tofu", 32], ["Test Fish", 33], ["Test Sauce", 34], ["Test Oil", 35], ["Test Egg", 36], ["Test Beans", 37]].map(([name, id]) => ({ kind: "category", food: { id: uuid(Number(id)), name, measure: "g" } }));
const bowlChoice = (id: number, each: number, changes: object) => ({ food_id: uuid(id), each, need: each * 2, in_stock: 1700, left: 1700, relies_on: "fresh", date: null, date_origin: null, missing: [], ...changes });
const bowlPart = (id: number, picks: number[], choices: object[], changes: object = {}) => ({ id: uuid(id), first_food_id: uuid(picks[0] ?? 36), name: null, min_count: 1, max_count: 1, picks: picks.map(uuid), choices, ...changes });
/** Rice; tofu, or fish past its date, or beans used up before; a sauce that lacks oil; and no egg in the house. */
const filledBowl = {
  template: { id: BOWL, name: "Test Bowl", type: null, archived_at: null, created_at: VERSION, updated_at: VERSION },
  parts: [
    bowlPart(41, [31], [bowlChoice(31, 90, {})], {}),
    bowlPart(42, [32], [bowlChoice(32, 100, { date: "2026-03-07" }), bowlChoice(33, 80, { left: 300, relies_on: "past_date", date: "2026-03-01" }), bowlChoice(37, 70, { left: 0, relies_on: null, missing: [uuid(37)] })], { name: "Test Protein" }),
    bowlPart(43, [34], [bowlChoice(34, 30, { in_stock: 0, left: 0, relies_on: null, missing: [uuid(35)] })], { name: "Test Sauces" }),
    bowlPart(44, [], [bowlChoice(36, 50, { in_stock: 0, left: 0, relies_on: null, missing: [uuid(36)] })], { min_count: 0, name: "Test Eggs" }),
  ],
};

function fakeHost(options: { as?: string; meals?: unknown[]; skips?: unknown[]; shares?: (number | null)[]; refuse?: string; nutrition?: unknown; preview?: (row: { person_id: string; origin: string }) => PortionPreviewWire["people"][number] | undefined } = {}) {
  const writes: { path: string; input: unknown }[] = [];
  const filledFor: unknown[] = [];
  const link: ClientLink<ClientContext> = {
    call: (path, input) => {
      const name = path.join(".");
      switch (name) {
        case "getWeekNutrition":
          return options.nutrition === undefined ? Promise.reject(new ORPCError("FORBIDDEN", { defined: true, status: 403, data: { code: "nutrition_off" } })) : Promise.resolve(options.nutrition);
        case "getWeek":
          return Promise.resolve({ start: "2026-03-02", end: "2026-03-08", today: "2026-03-04", slots: SLOTS, meals: options.meals ?? [], skips: options.skips ?? [] });
        case "listPeople":
          return Promise.resolve(PEOPLE);
        case "getMe":
          return Promise.resolve(PEOPLE.find((row) => row.id === (options.as ?? ALEX)));
        case "listUsualPortions":
          return Promise.resolve([{ person_id: ALEX, grams: 400, updated_at: VERSION }, { person_id: SAM, grams: null, updated_at: null }]);
        case "listRecipes":
          // One recipe of 800 g once, and one whose finished weight can't be said.
          return Promise.resolve([
            { recipe: { id: CHILI, name: "Test Chili" }, finished: { weight_g: 800, estimated: true } },
            { recipe: { id: uuid(10), name: "Test Broth" }, finished: { weight_g: null, estimated: true } },
          ]);
        case "getRecipe":
          return Promise.resolve({ finished: { weight_g: 600, estimated: false } });
        case "listFoods":
          return Promise.resolve([]);
        case "listBatches":
          return Promise.resolve([{ dish_id: uuid(7), date: "2026-03-04", slot_id: DINNER, recipe_id: CHILI, label, left_g: 350 }]);
        case "listTemplates":
          return Promise.resolve([{ template: { id: BOWL, name: "Test Bowl", updated_at: VERSION } }]);
        case "previewPortions":
          // Nobody has nutrition on, unless a test says otherwise.
          return Promise.resolve({ people: PreviewPortionsInput.parse(input).portions.map((row) => options.preview?.(row) ?? { person_id: row.person_id, capable: false, grams: null, unbalanced: null }) });
        case "suggestBowl":
          filledFor.push(input);
          return Promise.resolve(filledBowl);
        case "getFoods":
          return JSON.stringify(input).includes(BOWL_RICE) ? Promise.resolve(BOWL_FOODS) : Promise.resolve([{ kind: "product", food: { id: uuid(11), name: "Test Bar", measure: "g" }, product: { brand: null, package_size: null } }]);
        case "planEat": {
          // One package of the food is past its date, unless it is left out.
          const left = JSON.stringify(input).includes(uuid(12)) && !JSON.stringify(input).includes('"without":[]');
          return Promise.resolve({ packages: left ? [] : [{ package_id: uuid(12), product_id: uuid(11), amount: 30, past: "overdue", date: "2026-01-02", date_origin: "printed" }] });
        }
        case "personSettings":
          return Promise.resolve({ product_name_format: "{name}" });
        case "getSlots":
          return Promise.resolve({ slots: SLOTS, updated_at: VERSION });
        case "getSlotShares":
          return options.shares === undefined
            ? Promise.reject(new ORPCError("FORBIDDEN", { defined: true, status: 403, data: { code: "nutrition_off" } }))
            : Promise.resolve({ shares: SLOTS.map((slot, at) => ({ slot_id: slot.id, percent: options.shares?.[at] ?? null })), updated_at: VERSION });
        case "getSettings":
          return Promise.resolve({ week_start: "mon", updated_at: VERSION });
        default:
          writes.push({ path: name, input });
          if (options.refuse === name) {
            return Promise.reject(new ORPCError("REFUSED", { defined: true, status: 422, data: { code: "batch_in_use", entry_ids: [uuid(9)] } }));
          }
          return Promise.resolve(name === "updateSlots" ? { slots: SLOTS, updated_at: VERSION } : name === "updateSettings" ? { week_start: "sun", updated_at: VERSION } : undefined);
      }
    },
  };
  // One stand-in answers for every module: the operations' names don't collide.
  const api: PlannerApi = {
    planner: createTanstackQueryUtils(createORPCClient<ContractRouterClient<typeof plannerContract>>(link), { path: ["planner"] }),
    identity: createTanstackQueryUtils(createORPCClient<ContractRouterClient<typeof identityContract>>(link), { path: ["identity"] }),
    catalog: createTanstackQueryUtils(createORPCClient<ContractRouterClient<typeof catalogContract>>(link), { path: ["catalog"] }),
    recipes: createTanstackQueryUtils(createORPCClient<ContractRouterClient<typeof recipesContract>>(link), { path: ["recipes"] }),
  };
  return { api, writes, filledFor };
}

function show(api: PlannerApi, child: ReactNode) {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <PlannerApiProvider api={api}>{child}</PlannerApiProvider>
    </QueryClientProvider>,
  );
}

const cell = (day: string, slot: string) => screen.findByRole("group", { name: `${day}, ${slot}` });

test("a meal shows in its day and slot with what stock is short of, and past days can be added to", async () => {
  const { api } = fakeHost({ meals: [meal("2026-03-05")] });
  show(api, <PlanView locale="en" />);
  const thursday = await cell("Thursday 5", "Test Dinner");
  expect(within(thursday).getByRole("button", { name: /Test Chili.*1 food missing/u })).toBeTruthy();
  expect(within(await cell("Monday 2", "Test Dinner")).getByRole("button", { name: "Add to Monday 2, Test Dinner" })).toBeTruthy();
});

test("adding a recipe starts each person at their usual portion and makes the recipe so many times", async () => {
  const user = userEvent.setup();
  const { api, writes } = fakeHost();
  show(api, <PlanView locale="en" />);
  await user.click(within(await cell("Thursday 5", "Test Dinner")).getByRole("button", { name: "Add to Thursday 5, Test Dinner" }));
  const picker = await screen.findByRole<HTMLInputElement>("combobox", { name: "Recipe" });
  const panel = screen.getByRole("dialog", { name: "Add to Thursday 5, Test Dinner" });
  // Escape closes the list, not the panel; typing narrows it, and only recipes with a weight are in it.
  await user.click(picker);
  expect(screen.getAllByRole("option").map((option) => option.textContent.trim())).toEqual(["Test Bowl Template", "Test Chili"]);
  await user.keyboard("{Escape}");
  expect(screen.queryByRole("listbox")).toBeNull();
  expect(screen.getByRole("dialog")).toBeTruthy();
  await user.type(picker, "chi{Enter}");
  expect(picker.value).toBe("Test Chili");
  const add = within(panel).getByRole("button", { name: "Add Test Chili to Thursday 5" });
  // Sam has no usual portion, so an amount has to be typed.
  await user.click(add);
  expect(within(panel).getByRole("alert").textContent).toBe("Type an amount above 0 for Test Sam.");
  await user.type(within(panel).getByRole("textbox", { name: "Amount for Test Sam" }), "300,5");
  const make = within(panel).getByRole<HTMLInputElement>("textbox", { name: "Make about *" });
  expect(make.value).toBe("1");
  expect(within(panel).getByText("About 800 g")).toBeTruthy();
  await user.clear(make);
  await user.type(make, "0.5");
  expect(within(panel).getByRole("alert").textContent).toBe("The meals need 700.5 g: make at least 0.88 times the recipe.");
  await user.clear(make);
  await user.type(make, "1.5");
  expect(within(panel).getByText("About 1,200 g")).toBeTruthy();
  await user.click(add);
  await waitFor(() => { expect(screen.queryByRole("dialog")).toBeNull(); });
  expect(writes).toMatchObject([
    {
      path: "addEntry",
      input: { date: "2026-03-05", slot_id: DINNER, what: { kind: "cook", recipe_id: CHILI, extra_g: 499.5 }, portions: [{ person_id: ALEX, grams: 400, origin: "default" }, { person_id: SAM, grams: 300.5, origin: "manual" }] },
    },
  ]);
});

test("a recipe without a finished weight can't be added from its page, and says why", async () => {
  const { api } = fakeHost();
  show(api, <PlanView locale="en" recipe={uuid(10)} />);
  expect((await screen.findByText("Test Broth can’t be planned yet: it has no finished weight. Type one on the recipe."))).toBeTruthy();
  expect(screen.queryByRole("textbox", { name: "Make about *" })).toBeNull();
});

test("leftovers are added from a batch planned earlier, with nothing to make", async () => {
  const user = userEvent.setup();
  const { api, writes } = fakeHost();
  show(api, <PlanView locale="en" />);
  await user.click(within(await cell("Thursday 5", "Test Lunch")).getByRole("button", { name: "Add to Thursday 5, Test Lunch" }));
  await user.click(await screen.findByRole("tab", { name: "Leftovers" }));
  const batch = await screen.findByRole("radio", { name: "Test Chili, Wednesday 4" });
  expect(screen.getByText("350 g left").id).toBe(batch.getAttribute("aria-describedby"));
  await user.click(batch);
  expect(screen.queryByRole("textbox", { name: "Make about *" })).toBeNull();
  await user.click(screen.getByRole("checkbox", { name: "Test Sam" }));
  await user.click(screen.getByRole("button", { name: "Add Test Chili, Wednesday 4 to Thursday 5" }));
  await waitFor(() => { expect(screen.queryByRole("dialog")).toBeNull(); });
  expect(writes).toMatchObject([{ path: "addEntry", input: { what: { kind: "from_batch", batch_dish_id: uuid(7) }, portions: [{ person_id: ALEX, grams: 400 }] } }]);
});

test("a recipe opened from its page asks which day and meal", async () => {
  const { api } = fakeHost();
  show(api, <PlanView locale="en" recipe={CHILI} />);
  expect((await screen.findByLabelText<HTMLInputElement>("Day *")).value).toBe("2026-03-04");
  const panel = screen.getByRole("dialog", { name: "Add to the plan" });
  await waitFor(() => { expect(within(panel).getByRole<HTMLInputElement>("combobox", { name: "Recipe" }).value).toBe("Test Chili"); });
});

test("changing a meal keeps what later meals eat from it, and a refused removal says why", async () => {
  const user = userEvent.setup();
  const { api, writes } = fakeHost({ meals: [meal("2026-03-05")], refuse: "removeEntry" });
  show(api, <PlanView locale="en" />);
  await user.click(within(await cell("Thursday 5", "Test Dinner")).getByRole("button", { name: /Test Chili/u }));
  const panel = await screen.findByRole("dialog", { name: "Test Chili, Thursday 5" });
  expect(within(panel).getByText("Test Beans")).toBeTruthy();
  // 900 g of a recipe that makes 600 g once: 500 g for Alex, and leftovers that have outgrown the 100 g kept.
  await waitFor(() => { expect(within(panel).getByRole<HTMLInputElement>("textbox", { name: "Make about *" }).value).toBe("1.5"); });
  expect(within(panel).getByText("300 g of it is for later meals.")).toBeTruthy();
  await user.click(within(panel).getByRole("button", { name: "Remove from the plan" }));
  expect((await within(panel).findByRole("alert")).textContent).toBe("Another meal is eaten from this batch. Remove it first.");
  await user.click(within(panel).getByRole("checkbox", { name: "Test Sam" }));
  await user.type(within(panel).getByRole("textbox", { name: "Amount for Test Sam" }), "200");
  await user.click(within(panel).getByRole("button", { name: "Save" }));
  // The batch stays as it was, so it no longer covers the meals until it is made more often.
  expect(writes.some((write) => write.path === "updateEntry")).toBe(false);
  const make = within(panel).getByRole("textbox", { name: "Make about *" });
  await user.clear(make);
  await user.type(make, "2");
  await user.click(within(panel).getByRole("button", { name: "Save" }));
  await waitFor(() => { expect(screen.queryByRole("dialog")).toBeNull(); });
  expect(writes.at(-1)).toEqual({ path: "updateEntry", input: { id: MEAL, portions: [{ person_id: ALEX, grams: 500, origin: "manual" }, { person_id: SAM, grams: 200, origin: "manual" }], extra_g: 500, expected_updated_at: VERSION } });
});

test("a meal on a past day is only shown until it is corrected, which types who ate and leaves stock alone", async () => {
  const user = userEvent.setup();
  const { api, writes } = fakeHost({ meals: [{ ...meal("2026-03-02"), missing: null }] });
  show(api, <PlanView locale="en" />);
  await user.click(within(await cell("Monday 2", "Test Dinner")).getByRole("button", { name: /Test Chili/u }));
  const panel = await screen.findByRole("dialog");
  expect(await within(panel).findByText("This day has passed.")).toBeTruthy();
  expect(within(panel).queryByRole("button", { name: "Save" })).toBeNull();
  await user.click(within(panel).getByRole("button", { name: "Correct this meal" }));
  expect(within(panel).getByText("Stock doesn’t change.")).toBeTruthy();
  const amount = within(panel).getByRole("textbox", { name: "Amount for Test Alex" });
  await user.clear(amount);
  await user.type(amount, "350");
  await user.click(within(panel).getByRole("button", { name: "Save" }));
  await waitFor(() => { expect(screen.queryByRole("dialog")).toBeNull(); });
  expect(writes).toEqual([{ path: "correctEntry", input: { id: MEAL, portions: [{ person_id: ALEX, grams: 350 }], expected_updated_at: VERSION } }]);
});

test("a meal nobody planned is added to a past day with what was typed, with no template and nothing to make", async () => {
  const user = userEvent.setup();
  const { api, writes } = fakeHost();
  show(api, <PlanView locale="en" />);
  await user.click(within(await cell("Monday 2", "Test Dinner")).getByRole("button", { name: "Add to Monday 2, Test Dinner" }));
  const panel = await screen.findByRole("dialog");
  expect(within(panel).getByText("Stock doesn’t change.")).toBeTruthy();
  await user.click(await within(panel).findByRole("combobox", { name: "Recipe" }));
  expect(screen.getAllByRole("option").map((option) => option.textContent.trim())).toEqual(["Test Chili"]);
  await user.click(screen.getByRole("option", { name: "Test Chili" }));
  expect(within(panel).queryByRole("textbox", { name: "Make about *" })).toBeNull();
  await user.clear(within(panel).getByRole("textbox", { name: "Amount for Test Alex" }));
  await user.type(within(panel).getByRole("textbox", { name: "Amount for Test Alex" }), "80");
  await user.type(within(panel).getByRole("textbox", { name: "Amount for Test Sam" }), "60");
  await user.click(panel.querySelector("button[type=submit]") ?? panel);
  await waitFor(() => { expect(screen.queryByRole("dialog")).toBeNull(); });
  expect(writes).toMatchObject([{ path: "addPastEntry", input: { date: "2026-03-02", slot_id: DINNER, what: { kind: "cook", recipe_id: CHILI, extra_g: 0 }, portions: [{ person_id: ALEX, grams: 80, origin: "manual" }, { person_id: SAM, grams: 60, origin: "manual" }] } }]);
});

test("an organiser saves the slots whole, and the first day of the week", async () => {
  const user = userEvent.setup();
  const { api, writes } = fakeHost();
  show(api, <><SlotsCard locale="en" /><WeekStartCard locale="en" /></>);
  await user.click(await screen.findByRole("button", { name: "Move Test Dinner up" }));
  const slots = screen.getByRole("form", { name: "Meal slots" });
  await user.click(within(slots).getByRole("button", { name: "Save" }));
  await within(slots).findByText("Saved");
  const start = screen.getByRole("form", { name: "First day of the week" });
  await user.selectOptions(await within(start).findByRole("combobox"), "sun");
  await user.click(within(start).getByRole("button", { name: "Save" }));
  await within(start).findByText("Saved");
  expect(writes).toEqual([
    { path: "updateSlots", input: { slots: [{ id: DINNER, name: "Test Dinner" }, { id: LUNCH, name: "Test Lunch" }], expected_updated_at: VERSION } },
    { path: "updateSettings", input: { week_start: "sun", expected_updated_at: VERSION } },
  ]);
});

test("an organiser sets a usual portion; a member only reads it", async () => {
  const user = userEvent.setup();
  const { api, writes } = fakeHost();
  show(api, <UsualPortionField locale="en" personId={PersonId.parse(SAM)} name="Test Sam" />);
  const box = await screen.findByRole("textbox", { name: "Usual portion of Test Sam" });
  await user.type(box, "0");
  await user.click(screen.getByRole("button", { name: "Save" }));
  expect(screen.getByRole("alert").textContent).toBe("Type an amount above 0, or leave it empty.");
  await user.clear(box);
  await user.type(box, "350");
  await user.click(screen.getByRole("button", { name: "Save" }));
  await waitFor(() => { expect(writes).toEqual([{ path: "setUsualPortion", input: { person_id: SAM, grams: 350, expected_updated_at: null } }]); });
  cleanup();
  show(fakeHost({ as: SAM }).api, <UsualPortionField locale="en" personId={PersonId.parse(ALEX)} name="Test Alex" />);
  expect((await screen.findByRole<HTMLInputElement>("textbox", { name: "Usual portion of Test Alex" })).disabled).toBe(true);
});

test("eating a food past its date asks first, and eats it with the answer", async () => {
  const user = userEvent.setup();
  const bar = { ...meal("2026-03-04"), kind: "food", recipe_id: null, dish_id: null, food_id: uuid(11), label: { ...label, name: "Test Bar" }, extra_g: null, batch_g: null, later_g: null, cook_id: null, missing: null };
  const { api, writes } = fakeHost({ meals: [bar] });
  show(api, <PlanView locale="en" />);
  await user.click(within(await cell("Wednesday 4", "Test Dinner")).getByRole("button", { name: /Test Bar/u }));
  const panel = screen.getByRole("dialog");
  const eaten = within(panel).getByRole("button", { name: "Eaten" });
  await user.click(eaten);
  await within(panel).findByText("Use food past its date?");
  // Nothing is picked beforehand, and nothing is eaten without an answer.
  await user.click(eaten);
  expect(within(panel).getByRole("alert").textContent).toBe("Choose one.");
  expect(writes).toEqual([]);
  await user.click(within(panel).getByRole("radio", { name: "Use it" }));
  await user.click(eaten);
  await waitFor(() => { expect(writes).toHaveLength(1); });
  expect(writes[0]).toMatchObject({ path: "eat", input: { id: MEAL, without: [], past_date_ok: [uuid(12)] } });
});

test("a template is found like a recipe, fills a bowl that can be swapped, and is added for the ticked people", async () => {
  const user = userEvent.setup();
  const { api, writes, filledFor } = fakeHost();
  show(api, <PlanView locale="en" />);
  await user.click(within(await cell("Thursday 5", "Test Dinner")).getByRole("button", { name: "Add to Thursday 5, Test Dinner" }));
  await user.click(await screen.findByRole("combobox", { name: "Recipe" }));
  expect(screen.getAllByRole("option").map((option) => option.textContent)).toEqual(["Test Bowl Template", "Test Chili "]);
  await user.click(screen.getByRole("option", { name: "Test Bowl Template" }));

  const place = (name: string) => screen.getByRole<HTMLSelectElement>("combobox", { name });
  const says = (name: string) => document.getElementById(place(name).getAttribute("aria-describedby") ?? "")?.textContent;
  await screen.findByRole("combobox", { name: "Test Protein" });
  expect(place("Test Rice").selectedOptions[0]?.textContent).toBe("Test Rice, 1.7 kg");
  expect(says("Test Rice")).toBe("Test Alex 90 g, Test Sam 90 g");
  expect(within(place("Test Protein")).getAllByRole("option").map((option) => option.textContent)).toEqual(["Test Tofu, 1.7 kg", "Test Fish, 300 g", "Test Beans, used up by earlier meals"]);
  expect(says("Test Protein")).toBe("Test Alex 100 g, Test Sam 100 gDate Mar 7");
  expect(place("Test Sauces").selectedOptions[0]?.textContent).toBe("Test Sauce, missing Test Oil");
  expect(place("Test Eggs").selectedOptions[0]?.textContent).toBe("Leave out");
  expect(says("Test Eggs")).toBe("None in the house");
  expect(screen.getByRole("note").textContent).toBe("1 food isn’t in the houseTest Oil");
  // Nothing to multiply, and nothing to type: each box starts at one bowl.
  const box = (name: string) => screen.getByRole<HTMLInputElement>("textbox", { name: `Amount for ${name}` });
  expect([box("Test Alex").value, box("Test Sam").value]).toEqual(["220", "220"]);
  expect(screen.queryByRole("textbox", { name: "Make about" })).toBeNull();

  const undoAll = screen.getByRole<HTMLButtonElement>("button", { name: "Undo all swaps" });
  expect(undoAll.disabled).toBe(true);
  await user.selectOptions(place("Test Eggs"), "Test Egg, none in the house");
  expect(screen.getByRole("note").textContent).toBe("2 foods aren’t in the houseTest Oil and Test Egg");
  await user.selectOptions(place("Test Protein"), "Test Fish, 300 g");
  expect(says("Test Protein")).toBe("Test Alex 80 g, Test Sam 80 gPast its date: Mar 1.");
  await user.click(screen.getByRole("button", { name: "Undo the swap: Test Eggs" }));
  expect(place("Test Eggs").value).toBe("");
  await user.click(undoAll);
  expect(place("Test Protein").value).toBe(uuid(32));
  await user.selectOptions(place("Test Protein"), "Test Fish, 300 g");

  // Sam doesn't eat: the bowl is filled again for one, and the swap stays.
  await user.click(screen.getByRole("checkbox", { name: "Test Sam" }));
  await waitFor(() => { expect(filledFor.at(-1)).toEqual({ template_id: BOWL, date: "2026-03-05", slot_id: DINNER, people: [ALEX] }); });
  expect(says("Test Protein")).toBe("Test Alex 80 gPast its date: Mar 1.");
  // A typed portion is more or less of the whole bowl.
  await user.clear(box("Test Alex"));
  await user.type(box("Test Alex"), "400");
  expect(says("Test Protein")).toBe("Test Alex 160 gPast its date: Mar 1.");
  const add = screen.getByRole<HTMLButtonElement>("button", { name: "Add Test Bowl to Thursday 5" });
  await waitFor(() => { expect(add.disabled).toBe(false); });
  await user.click(add);
  await waitFor(() => { expect(screen.queryByRole("dialog")).toBeNull(); });
  expect(writes).toMatchObject([
    {
      path: "addBowl",
      input: { template_id: BOWL, template_updated_at: VERSION, date: "2026-03-05", slot_id: DINNER, people: [ALEX], parts: [{ part_id: uuid(41), food_ids: [BOWL_RICE] }, { part_id: uuid(42), food_ids: [uuid(33)] }, { part_id: uuid(43), food_ids: [uuid(34)] }, { part_id: uuid(44), food_ids: [] }], portions: [{ person_id: ALEX, grams: 400, origin: "manual" }] },
    },
  ]);
});

/** Someone with nutrition on and an energy target, whose portion comes to 450 g. */
const sizedAlex = (row: { person_id: string; origin: string }) => (row.person_id === ALEX ? { person_id: PersonId.parse(ALEX), capable: true, grams: row.origin === "auto" ? 450 : null, unbalanced: null } : undefined);

test("a portion worked out from targets says so, is locked by typing, and can be put back (F3)", async () => {
  const user = userEvent.setup();
  const { api, writes } = fakeHost({ preview: sizedAlex });
  show(api, <PlanView locale="en" />);
  await user.click(within(await cell("Thursday 5", "Test Dinner")).getByRole("button", { name: "Add to Thursday 5, Test Dinner" }));
  await user.type(await screen.findByRole("combobox", { name: "Recipe" }), "chili{Enter}");
  const box = screen.getByRole<HTMLInputElement>("textbox", { name: "Amount for Test Alex" });
  await screen.findByText("Automatic");
  expect(box.value).toBe("450");
  await user.clear(box);
  await user.type(box, "300");
  expect(screen.getByText("Set by you")).toBeTruthy();
  await user.click(screen.getByRole("button", { name: "Back to automatic" }));
  await screen.findByText("Automatic");
  expect(box.value).toBe("450");
  await user.type(screen.getByRole("textbox", { name: "Amount for Test Sam" }), "250");
  const add = screen.getByRole<HTMLButtonElement>("button", { name: "Add Test Chili to Thursday 5" });
  await waitFor(() => { expect(add.disabled).toBe(false); });
  await user.click(add);
  await waitFor(() => { expect(writes).toHaveLength(1); });
  expect(writes[0]).toMatchObject({ path: "addEntry", input: { portions: [{ person_id: ALEX, grams: 450, origin: "auto" }, { person_id: SAM, grams: 250, origin: "manual" }] } });
});

test("a portion that can't be worked out names the meal and the food that lacks a value", async () => {
  const user = userEvent.setup();
  const why = { date: LocalDate.parse("2026-03-06"), slot_id: MealSlotId.parse(LUNCH), food_id: FoodId.parse(uuid(11)), label: { name: "Test Pesto", brand: null, package_size: null, measure: "g" as const, deleted: false }, codes: ["protein" as const] };
  const { api } = fakeHost({ preview: (row) => (row.person_id === ALEX ? { person_id: PersonId.parse(ALEX), capable: true, grams: null, unbalanced: why } : undefined) });
  show(api, <PlanView locale="en" />);
  await user.click(within(await cell("Thursday 5", "Test Dinner")).getByRole("button", { name: "Add to Thursday 5, Test Dinner" }));
  await user.type(await screen.findByRole("combobox", { name: "Recipe" }), "chili{Enter}");
  expect((await screen.findByRole("alert")).textContent).toBe("Test Alex’s portion can’t be worked out: Test Pesto, in Friday’s test lunch, has no protein value.");
  expect(screen.getByRole("link", { name: "Test Pesto" }).getAttribute("href")).toBe(`/foods/${uuid(11)}`);
});

test("a template with nobody ticked can't be added, and says why", async () => {
  const user = userEvent.setup();
  const { api, writes } = fakeHost();
  show(api, <PlanView locale="en" />);
  await user.click(within(await cell("Thursday 5", "Test Dinner")).getByRole("button", { name: "Add to Thursday 5, Test Dinner" }));
  await user.type(await screen.findByRole("combobox", { name: "Recipe" }), "bowl{Enter}");
  await user.click(await screen.findByRole("checkbox", { name: "Test Alex" }));
  await user.click(screen.getByRole("checkbox", { name: "Test Sam" }));
  expect(screen.queryByRole("heading", { name: "The bowl" })).toBeNull();
  await user.click(screen.getByRole("button", { name: "Add Test Bowl to Thursday 5" }));
  expect(screen.getByRole("alert").textContent).toBe("Tick at least one person.");
  expect(writes).toEqual([]);
});

test("a template is added from its page with its bowl already filled, for a day chosen here", async () => {
  const user = userEvent.setup();
  const { api, writes } = fakeHost();
  show(api, <PlanView locale="en" template={BOWL} />);
  expect((await screen.findByRole<HTMLInputElement>("combobox", { name: "Recipe" })).value).toBe("Test Bowl");
  await screen.findByRole("combobox", { name: "Test Protein" });
  const add = screen.getByRole<HTMLButtonElement>("button", { name: "Add Test Bowl to Wednesday 4" });
  await waitFor(() => { expect(add.disabled).toBe(false); });
  await user.click(add);
  await waitFor(() => { expect(writes).toMatchObject([{ path: "addBowl", input: { template_id: BOWL, date: "2026-03-04", people: [ALEX, SAM] } }]); });
});

const PESTO = uuid(20);
const known = (min: number, max = min) => ({ status: "known", range: { min, max } });
const on = { status: "on", side: null, could_be: "on" };
const lacking = { status: "data_missing", missing: [PESTO] };
const values = { energy_kcal: known(1960, 2130), protein: known(98), fat: known(60), carbohydrate: known(250), fibre: { status: "at_least", range: { min: 12, max: 12 }, could_add: 3, missing: [PESTO] }, sugars: known(40), saturated_fat: known(18), salt: known(4) };
const weekOf = (code: string, mark: unknown) => ({ days: 1, total: code === "energy_kcal" ? { min: 1960, max: 2130 } : { min: 98, max: 98 }, target: code === "energy_kcal" ? 2000 : 100, average: code === "energy_kcal" ? { min: 1960, max: 2130 } : { min: 98, max: 98 }, average_target: code === "energy_kcal" ? 2000 : 100, total_could_add: code === "energy_kcal" ? 200 : 0, average_could_add: code === "energy_kcal" ? 200 : 0, missing: code === "energy_kcal" ? [PESTO] : [], mark, could_be_over: code === "energy_kcal" });
const accuracy = { generic: [PESTO], assumed_density: [], to_taste: [] };
const NUTRITION = {
  start: "2026-03-02",
  end: "2026-03-08",
  reader: { energy_unit: "kcal", on_target_percent: 10, close_percent: 20 },
  person_ids: [ALEX, SAM],
  not_saved: [
    { person_id: ALEX, date: "2026-03-02" },
    { person_id: SAM, date: "2026-03-02" },
    { person_id: SAM, date: "2026-03-03" },
  ],
  days: [{ person_id: ALEX, date: "2026-03-04", values, marks: { energy_kcal: on, protein: { status: "close", side: "under", could_be: "close" }, fat: lacking }, accuracy, causes: [] }],
  weeks: [
    {
      person_id: ALEX,
      nutrients: { energy_kcal: weekOf("energy_kcal", on), protein: weekOf("protein", on), fat: weekOf("fat", lacking), carbohydrate: weekOf("carbohydrate", on) },
      per_day: values,
      mix: { planned: { protein: 0.25, carbohydrate: 0.5, fat: 0.25 }, target: null },
      ranged_by: [{ food_id: PESTO, adds: { energy_kcal: 170, protein: 0, fat: 0, carbohydrate: 0, fibre: 0, sugars: 0, saturated_fat: 0, salt: 0 } }],
      accuracy,
      missing_values: { food_ids: [PESTO], could_add: { energy_kcal: 200, protein: 0, fat: 0, carbohydrate: 0, fibre: 3, sugars: 0, saturated_fat: 0, salt: 0 } },
      estimated: [],
      skipped_meals: 0,
      flags: [
        { code: "salt", limit: 5, state: "not_met", value: { min: 5.6, avg: 5.6, max: 5.6 }, could_add: 0, missing: [] },
        { code: "fat", limit: 30, state: "could_go_either_way", value: { min: 28, avg: 30, max: 33 }, could_add: 0, missing: [] },
      ],
      skipped_days: 0,
    },
  ],
  foods: [{ food_id: PESTO, label: { name: "Test Pesto", brand: null, package_size: null, measure: "g", deleted: false } }],
};

test("a day has each person's marks and no numbers, and the week opens its breakdown (F6)", async () => {
  const user = userEvent.setup();
  const { api } = fakeHost({ meals: [meal("2026-03-04")], nutrition: NUTRITION });
  show(api, <PlanView locale="en" />);
  const row = await screen.findByRole("group", { name: "Energy and macros" });
  const day = within(row).getByRole("group", { name: /Wednesday/u });
  const marks = within(day).getAllByRole("img").map((mark) => mark.getAttribute("aria-label"));
  expect(marks).toEqual(["Energy: on target", "Protein: slightly below target", "Fat: data missing"]);
  expect(within(day).getByText("Data missing: Test Pesto")).toBeDefined();
  expect(`${day.textContent}${marks.join()}`).not.toMatch(/\d/u);
  expect(within(within(row).getByRole("group", { name: /Monday/u })).getByText("No saved nutrition for this day")).toBeDefined();
  // Where only some have nothing saved, it says who.
  expect(within(within(row).getByRole("group", { name: /Tuesday/u })).getByText("Test Sam").parentElement?.textContent).toBe("Test SamNo saved nutrition for this day");
  // One line for a desktop and one for a phone; only one is ever shown.
  expect(screen.getAllByRole("link", { name: "Change" }).length).toBeGreaterThan(0);

  await user.click(screen.getByRole("button", { name: "Test Alex’s week: see the breakdown" }));
  const panel = await screen.findByRole("dialog");
  expect(within(panel).getByText("Could be over your 2,000 kcal a day, because of Test Pesto.")).toBeDefined();
  expect(within(panel).getByText("12–15 g")).toBeDefined();
  // The upper end of the week's energy includes what could be missing, and the food is named (F6, F11).
  expect(within(panel).getByText(/1,960–2,330 kcal|1,960–2,330 of/u)).toBeDefined();
  expect(within(panel).getByText("Test Pesto has no value: over the week that could add up to 200 kcal and 3 g fibre.")).toBeDefined();
  expect(within(panel).getByText("Test Pesto is a category, so its values are a range.")).toBeDefined();
  expect(within(panel).getByText("Salt, at most 5 g")).toBeDefined();
  expect(within(panel).getByText("Over")).toBeDefined();
  expect(within(panel).getByText("Total fat, at most 30% of energy")).toBeDefined();
  expect(within(panel).getByText("Could go either way")).toBeDefined();
  expect(screen.getAllByText("1 WHO guideline not met").length).toBeGreaterThan(0);
});

test("choosing a person shows their meals in grams and leaves out the reader's line for someone else (F6)", async () => {
  const user = userEvent.setup();
  const { api } = fakeHost({ meals: [meal("2026-03-04")], nutrition: NUTRITION });
  show(api, <PlanView locale="en" />);
  await user.selectOptions(await screen.findByRole("combobox", { name: "Show plan for" }), "Test Alex");
  expect(screen.getAllByText("500 g").length).toBeGreaterThan(0);
  // One line for a desktop and one for a phone; only one is ever shown.
  expect(screen.getAllByRole("link", { name: "Change" }).length).toBeGreaterThan(0);
  await user.selectOptions(screen.getByRole("combobox", { name: "Show plan for" }), "Test Sam");
  expect(screen.queryAllByRole("link", { name: "Change" })).toEqual([]);
  expect(screen.queryByText("Test Chili")).toBeNull();
});

const skip = (person_id: string, date = "2026-03-05") => ({ date, slot_id: DINNER, person_id });

test("skipping a meal from a slot takes everyone without one there (F2a)", async () => {
  const user = userEvent.setup();
  const { api, writes } = fakeHost({ meals: [meal("2026-03-05")] });
  show(api, <PlanView locale="en" />);
  await user.click(within(await cell("Thursday 5", "Test Dinner")).getByRole("button", { name: "Add to Thursday 5, Test Dinner" }));
  const panel = await screen.findByRole("dialog");
  await user.click(await within(panel).findByRole("tab", { name: "Skip" }));
  expect(within(panel).getByRole<HTMLInputElement>("checkbox", { name: "Test Alex" }).disabled).toBe(true);
  expect(within(panel).getByRole<HTMLInputElement>("checkbox", { name: "Test Sam" }).checked).toBe(true);
  await user.click(within(panel).getByRole("button", { name: "Skip Test Dinner on Thursday 5" }));
  await waitFor(() => { expect(screen.queryByRole("dialog")).toBeNull(); });
  expect(writes).toEqual([{ path: "skipMeal", input: { date: "2026-03-05", slot_id: DINNER, people: [SAM] } }]);
});

test("a skipped meal is named in its slot and can be undone", async () => {
  const user = userEvent.setup();
  const { api, writes } = fakeHost({ skips: [skip(SAM), skip(ALEX, "2026-03-06"), skip(SAM, "2026-03-06")] });
  show(api, <PlanView locale="en" />);
  expect(await within(await cell("Friday 6", "Test Dinner")).findByRole("button", { name: "Skipped" })).toBeTruthy();
  await user.click(await within(await cell("Thursday 5", "Test Dinner")).findByRole("button", { name: "Skipped: Test Sam" }));
  const panel = await screen.findByRole("dialog", { name: "Thursday 5, Test Dinner: skipped" });
  await user.click(within(panel).getByRole("button", { name: "Undo skip for Test Sam" }));
  await waitFor(() => { expect(writes).toEqual([{ path: "undoSkip", input: { date: "2026-03-05", slot_id: DINNER, people: [SAM] } }]); });
});

test("someone unticked on a planned meal can be set to skip it", async () => {
  const user = userEvent.setup();
  const { api, writes } = fakeHost({ meals: [{ ...meal("2026-03-05"), batch_g: 600, later_g: 0 }] });
  show(api, <PlanView locale="en" />);
  await user.click(within(await cell("Thursday 5", "Test Dinner")).getByRole("button", { name: /Test Chili/u }));
  const panel = await screen.findByRole("dialog");
  await user.click(await within(panel).findByRole("checkbox", { name: "Test Sam skips, eats something else" }));
  await user.click(within(panel).getByRole("button", { name: "Save" }));
  await waitFor(() => { expect(screen.queryByRole("dialog")).toBeNull(); });
  expect(writes.map((write) => write.path)).toEqual(["updateEntry", "skipMeal"]);
  expect(writes[1]?.input).toEqual({ date: "2026-03-05", slot_id: DINNER, people: [SAM] });
});

test("meal shares are saved only when they add up to 100 (F3a)", async () => {
  const user = userEvent.setup();
  const { api, writes } = fakeHost({ shares: [null, null] });
  show(api, <SlotSharesCard locale="en" />);
  const card = await screen.findByRole("form", { name: "How you spread your day" });
  const [first, second] = within(card).getAllByRole("textbox");
  if (first === undefined || second === undefined) {
    throw new Error("a box for each slot");
  }
  await user.type(first, "60");
  await user.type(second, "30");
  await user.click(within(card).getByRole("button", { name: "Save" }));
  expect(within(card).getByRole("alert").textContent).toBe("These add up to 90%. Make it 100%.");
  expect(writes).toEqual([]);
  await user.clear(second);
  await user.type(second, "40");
  await user.click(within(card).getByRole("button", { name: "Save" }));
  await waitFor(() => { expect(writes.map((write) => write.path)).toEqual(["setSlotShares"]); });
});

test("when the only eater skips instead, the meal comes off the plan", async () => {
  const user = userEvent.setup();
  const one = meal("2026-03-05");
  const { api, writes } = fakeHost({ meals: [{ ...one, batch_g: 600, later_g: 0, portions: one.portions.slice(0, 1) }] });
  show(api, <PlanView locale="en" />);
  await user.click(within(await cell("Thursday 5", "Test Dinner")).getByRole("button", { name: /Test Chili/u }));
  const panel = await screen.findByRole("dialog");
  await user.click(await within(panel).findByRole("checkbox", { name: "Test Alex" }));
  await user.click(within(panel).getByRole("checkbox", { name: "Test Alex skips, eats something else" }));
  await user.click(within(panel).getByRole("button", { name: "Remove and skip" }));
  await waitFor(() => { expect(writes.map((write) => write.path)).toEqual(["removeEntry", "skipMeal"]); });
});

test("H1: today's meals by slot with each person's grams, whose batch it is, what is missing and Cooked", async () => {
  const today = "2026-03-04";
  const portions = [{ person_id: ALEX, grams: 500, origin: "manual" }, { person_id: SAM, grams: 300, origin: "manual" }];
  const soup = { ...meal(today), id: uuid(50), slot_id: LUNCH, kind: "from_batch", label: { ...label, name: "Test Soup" }, batch_date: "2026-03-02", missing: null, portions };
  const porridge = { ...meal(today), id: uuid(51), slot_id: LUNCH, position: 1, label: { ...label, name: "Test Porridge" }, done: true, missing: null, portions };
  const { api } = fakeHost({ as: SAM, meals: [soup, porridge, { ...meal(today), portions }, meal("2026-03-05")] });
  show(api, <TodayMeals locale="en" />);
  const [first, second, third, ...more] = await screen.findAllByRole("listitem");
  expect(more).toEqual([]);
  // The reader's own portion first, as "You".
  expect(first?.textContent).toContain("Test LunchTest Soupfrom Monday’s batchYou 300 gTest Alex 500 g");
  expect(within(first ?? document.body).queryByRole("link", { name: "Cooked" })).toBeNull();
  expect(within(second ?? document.body).getByText("Cooked")).toBeTruthy();
  expect(within(second ?? document.body).queryByRole("link", { name: "Cooked" })).toBeNull();
  expect(within(third ?? document.body).getByText("1 food missing")).toBeTruthy();
  expect(within(third ?? document.body).getByRole("link", { name: "Cooked" }).getAttribute("href")).toBe(`/log?recipe=${CHILI}&make=900&meal=${MEAL}&date=${today}`);
});

test("H1: with nothing planned today, Home offers to plan it", async () => {
  const { api } = fakeHost({ meals: [meal("2026-03-05")] });
  show(api, <TodayMeals locale="en" />);
  expect(await screen.findByText("Nothing planned today")).toBeTruthy();
  expect(screen.getByRole("link", { name: "Plan today" }).getAttribute("href")).toBe("/plan?date=2026-03-04");
});
