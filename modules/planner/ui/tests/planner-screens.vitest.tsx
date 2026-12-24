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
import { PersonId } from "@gramstock/shared/ids";
import { PlannerApiProvider, type PlannerApi } from "../src/api.tsx";
import { PlanView } from "../src/plan-view.tsx";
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

function fakeHost(options: { as?: string; meals?: unknown[]; refuse?: string } = {}) {
  const writes: { path: string; input: unknown }[] = [];
  const link: ClientLink<ClientContext> = {
    call: (path, input) => {
      const name = path.join(".");
      switch (name) {
        case "getWeek":
          return Promise.resolve({ start: "2026-03-02", end: "2026-03-08", today: "2026-03-04", slots: SLOTS, meals: options.meals ?? [] });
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
        case "getFoods":
          return Promise.resolve([{ kind: "product", food: { id: uuid(11), name: "Test Bar", measure: "g" }, product: { brand: null, package_size: null } }]);
        case "planEat": {
          // One package of the food is past its date, unless it is left out.
          const left = JSON.stringify(input).includes(uuid(12)) && !JSON.stringify(input).includes('"without":[]');
          return Promise.resolve({ packages: left ? [] : [{ package_id: uuid(12), product_id: uuid(11), amount: 30, past: "overdue", date: "2026-01-02" }] });
        }
        case "personSettings":
          return Promise.resolve({ product_name_format: "{name}" });
        case "getSlots":
          return Promise.resolve({ slots: SLOTS, updated_at: VERSION });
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
  return { api, writes };
}

function show(api: PlannerApi, child: ReactNode) {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <PlannerApiProvider api={api}>{child}</PlannerApiProvider>
    </QueryClientProvider>,
  );
}

const cell = (day: string, slot: string) => screen.findByRole("group", { name: `${day}, ${slot}` });

test("a meal shows in its day and slot with what stock is short of, and past days can't be added to", async () => {
  const { api } = fakeHost({ meals: [meal("2026-03-05")] });
  show(api, <PlanView locale="en" />);
  const thursday = await cell("Thursday 5", "Test Dinner");
  expect(within(thursday).getByRole("button", { name: /Test Chili.*1 food missing/u })).toBeTruthy();
  expect(within(await cell("Monday 2", "Test Dinner")).queryByRole("button")).toBeNull();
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
  expect(screen.getAllByRole("option").map((option) => option.textContent)).toEqual(["Test Chili"]);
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

test("a meal on a past day is only shown", async () => {
  const user = userEvent.setup();
  const { api } = fakeHost({ meals: [{ ...meal("2026-03-02"), missing: null }] });
  show(api, <PlanView locale="en" />);
  await user.click(within(await cell("Monday 2", "Test Dinner")).getByRole("button", { name: /Test Chili/u }));
  const panel = await screen.findByRole("dialog");
  expect(await within(panel).findByText("This day has passed, so the meal can’t be changed here.")).toBeTruthy();
  expect(within(panel).queryByRole("button", { name: "Save" })).toBeNull();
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
