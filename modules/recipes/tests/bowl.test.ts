// F14: which foods fill a template's parts for one meal, as a pure function on made-up packages.
import { expect, test } from "bun:test";
import type { AvailableView, Lot } from "@gramstock/stock-contract/inputs";
import { gram, Grams } from "@gramstock/shared/amounts/gram";
import { LocalDate, Timestamp } from "@gramstock/shared/dates";
import { FoodId, newId, RecipeId, RecipeIngredientId, RecipeStepId, RecipeTemplatePartId } from "@gramstock/shared/ids";
import { fillBowl, lotsLeft, stockOf } from "../src/bowl.ts";
import type { BowlPart, FilledPart } from "../src/bowl.ts";
import type { Dish } from "../src/cookable.ts";

const AT = Timestamp.parse("2026-02-01T09:00:00.000Z");
const date = (iso: string): LocalDate => LocalDate.parse(iso);

interface Pack {
  readonly date?: string;
  readonly frozen?: boolean;
  readonly past?: boolean;
  /** Its date was worked out, not printed. */
  readonly estimated?: boolean;
}

/** Packages in the order they are added, but those past their date last, as stock gives them. */
class Kitchen {
  private readonly lots: Lot[] = [];
  private readonly members = new Map<FoodId, readonly FoodId[]>();
  private readonly free = new Set<FoodId>();
  readonly dishes = new Map<FoodId, Dish>();

  product(...packs: (readonly [grams: number, pack?: Pack])[]): FoodId {
    const id = newId(FoodId);
    this.members.set(id, [id]);
    for (const [grams, pack = {}] of packs) {
      this.lots.push({ product_id: id, amount: gram.of(grams), date: pack.date === undefined ? null : date(pack.date), date_origin: pack.estimated === true ? "default" : "printed", frozen: pack.frozen === true, past_today: null, past: pack.past === true ? "overdue" : null });
    }
    return id;
  }

  category(...members: FoodId[]): FoodId {
    const id = newId(FoodId);
    this.members.set(id, members);
    return id;
  }

  neverStocked(): FoodId {
    const id = newId(FoodId);
    this.free.add(id);
    return id;
  }

  /** 100 g of a dish takes 100 g of each of these foods. */
  dish(...from: FoodId[]): FoodId {
    const id = this.product();
    const line = (food_id: FoodId) => ({ id: newId(RecipeIngredientId), recipe_id: newId(RecipeId), step_id: newId(RecipeStepId), position: 0, food_id, amount: gram.of(100), optional: false, note: null, created_at: AT, updated_at: AT });
    this.dishes.set(id, { ingredients: from.map(line), finished: gram.of(100) });
    return id;
  }

  private inOrder(): Lot[] {
    return this.lots.toSorted((a, b) => Number(a.past !== null) - Number(b.past !== null));
  }

  private foods(): AvailableView[] {
    const zero = Grams.parse(0);
    const products = new Set(this.lots.map((lot) => lot.product_id));
    const stocked = Array.from(this.members, ([food_id, members]): AvailableView => ({
      status: "stocked",
      food_id,
      measure: "g",
      amount: zero,
      packages: 0,
      probably_empty: 0,
      left_out: [],
      holdings: members.filter((member) => products.has(member)).map((product_id) => ({ product_id, amount: zero, frozen: zero, own_amount: zero })),
    }));
    return [...stocked, ...Array.from(this.free, (food_id): AvailableView => ({ status: "not_stocked", food_id }))];
  }

  /** `used` is what earlier meals take of each product. */
  fill(parts: readonly BowlPart[], used: ReadonlyMap<FoodId, number> = new Map(), tries?: number): FilledPart[] {
    return fillBowl(parts, this.dishes, this.foods(), lotsLeft(this.inOrder(), used), tries);
  }

  picks(parts: readonly BowlPart[], used?: ReadonlyMap<FoodId, number>): (readonly FoodId[])[] {
    return this.fill(parts, used).map((part) => part.picks);
  }

  stock(): Map<FoodId, AvailableView> {
    return stockOf(this.foods(), this.inOrder());
  }
}

function part(picks: number, ...choices: (readonly [FoodId, number])[]): BowlPart {
  return { id: newId(RecipeTemplatePartId), picks, max: picks, choices: choices.map(([food, grams]) => ({ food, amount: gram.of(grams) })) };
}

const upTo = (asked: BowlPart, max: number): BowlPart => ({ ...asked, max });

/** A minimum of 0: left out without a food that covers everyone. */
const optional = (asked: BowlPart): BowlPart => ({ ...asked, picks: 0 });

test("the food with the soonest date comes first, one without a date after those with one", () => {
  const kitchen = new Kitchen();
  const none = kitchen.product([500]);
  const later = kitchen.product([500, { date: "2026-03-09" }]);
  const sooner = kitchen.product([500, { date: "2026-03-05" }]);
  const [filled] = kitchen.fill([part(1, [none, 100], [later, 100], [sooner, 100])]);
  expect(filled?.picks).toEqual([sooner]);
  expect(filled?.choices.map((choice) => [choice.food, choice.date, choice.relies_on])).toEqual([
    [sooner, date("2026-03-05"), "fresh"],
    [later, date("2026-03-09"), "fresh"],
    [none, null, "fresh"],
  ]);
});

test("in date first, then what needs the freezer, then what needs food past its date", () => {
  const kitchen = new Kitchen();
  const past = kitchen.product([500, { date: "2026-03-01", past: true }]);
  const frozen = kitchen.product([500, { date: "2026-03-02", frozen: true }]);
  const fresh = kitchen.product([500, { date: "2026-03-20" }]);
  // Some of it is in date, but not enough for everyone.
  const mixed = kitchen.product([50, { date: "2026-03-21" }], [500, { date: "2026-02-20", past: true }]);
  const choices = kitchen.fill([part(1, [past, 100], [mixed, 100], [frozen, 100], [fresh, 100])])[0]?.choices;
  expect(choices?.map((choice) => [choice.food, choice.relies_on])).toEqual([[fresh, "fresh"], [frozen, "frozen"], [mixed, "past_date"], [past, "past_date"]]);
});

test("a food must cover everyone; if none does, the one that gets furthest is taken, with how much there is", () => {
  const kitchen = new Kitchen();
  const little = kitchen.product([100, { date: "2026-03-05" }]);
  const enough = kitchen.product([300, { date: "2026-03-20" }]);
  expect(kitchen.picks([part(1, [little, 250], [enough, 250])])).toEqual([[enough]]);
  const [short] = kitchen.fill([part(1, [little, 400], [enough, 400])]);
  expect(short?.picks).toEqual([enough]);
  expect(short?.choices[0]).toMatchObject({ need: gram.of(400), left: gram.of(300), relies_on: null });
});

test("with nothing in the house, a part takes its first food, and an optional one is left out", () => {
  const kitchen = new Kitchen();
  const [salmon, tofu, garnish] = [kitchen.product(), kitchen.product(), kitchen.product([10])];
  expect(kitchen.picks([part(1, [salmon, 100], [tofu, 100]), optional(part(1, [garnish, 20]))])).toEqual([[salmon], []]);
});

test("a part that asks for two takes what covers everyone, then the next best; one with a minimum of 0 only the first", () => {
  const kitchen = new Kitchen();
  const [peas, corn, kale] = [kitchen.product([500]), kitchen.product(), kitchen.product([40])];
  const vegetables = part(2, [corn, 80], [kale, 80], [peas, 80]);
  expect(kitchen.picks([vegetables])).toEqual([[peas, kale]]);
  expect(kitchen.picks([optional(vegetables)])).toEqual([[peas]]);
});

test("every minimum is filled before a part gets more, so an extra never takes what another needs", () => {
  const kitchen = new Kitchen();
  const egg = kitchen.product([100]);
  const tofu = kitchen.product([100]);
  const first = upTo(part(1, [egg, 100], [tofu, 100]), 2);
  expect(kitchen.picks([first, part(1, [egg, 100])])).toEqual([[tofu], [egg]]);
  // With nothing else to fill its minimum, the first part gets the extra once the others have theirs.
  expect(kitchen.picks([first, part(1, [kitchen.product([100]), 100])])[0]).toHaveLength(2);
});

test("a part short of its minimum takes a food to buy, and nothing to buy beyond it", () => {
  const kitchen = new Kitchen();
  const [peas, corn, kale] = [kitchen.product([80]), kitchen.product(), kitchen.product()];
  const choices = [[corn, 80], [kale, 80], [peas, 80]] as const;
  expect(kitchen.picks([upTo(part(2, ...choices), 3)])[0]).toHaveLength(2);
  expect(kitchen.picks([upTo(part(1, ...choices), 3)])).toEqual([[peas]]);
  expect(kitchen.picks([upTo(part(0, [corn, 80]), 2)])).toEqual([[]]);
});

test("a part without a maximum takes all that covers everyone, after every minimum", () => {
  const kitchen = new Kitchen();
  const [peas, corn, kale] = [kitchen.product([100]), kitchen.product(), kitchen.product([500])];
  const any: BowlPart = { ...optional(part(1, [peas, 80], [corn, 80], [kale, 80])), max: null };
  expect(kitchen.picks([any])[0]).toEqual([peas, kale]);
  expect(kitchen.picks([any, part(1, [peas, 80])])).toEqual([[kale], [peas]]);
});

test("an optional part never takes what another part needs, wherever it stands", () => {
  const kitchen = new Kitchen();
  const egg = kitchen.product([100]);
  expect(kitchen.picks([optional(part(1, [egg, 100])), part(1, [egg, 100])])).toEqual([[], [egg]]);
});

test("a food allowed in two parts serves both only when there is enough for both", () => {
  const kitchen = new Kitchen();
  const egg = kitchen.product([150, { date: "2026-03-05" }]);
  const tofu = kitchen.product([500, { date: "2026-03-20" }]);
  expect(kitchen.picks([part(1, [egg, 100], [tofu, 100]), part(1, [egg, 100], [tofu, 100])])).toEqual([[egg], [tofu]]);
  expect(kitchen.picks([part(1, [egg, 75]), part(1, [egg, 75])])).toEqual([[egg], [egg]]);
  // The first part gives up its best food when the second can use nothing else.
  expect(kitchen.picks([part(1, [egg, 100], [tofu, 100]), part(1, [egg, 100])])).toEqual([[tofu], [egg]]);
});

test("what earlier meals take is gone, and it is the packages cooked first that go", () => {
  const kitchen = new Kitchen();
  const salmon = kitchen.product([200, { date: "2026-03-05" }], [200, { date: "2026-03-12" }]);
  const tofu = kitchen.product([500, { date: "2026-03-09" }]);
  const protein = part(1, [salmon, 200], [tofu, 200]);
  expect(kitchen.picks([protein])).toEqual([[salmon]]);
  expect(kitchen.picks([protein], new Map([[salmon, gram.of(200)]]))).toEqual([[tofu]]);
  expect(kitchen.fill([protein], new Map([[salmon, gram.of(200)]]))[0]?.choices[1]).toMatchObject({ food: salmon, left: gram.of(200), date: date("2026-03-12") });
  expect(kitchen.picks([protein], new Map([[salmon, gram.of(400)], [tofu, gram.of(500)]]))).toEqual([[salmon]]);
});

test("a food never stocked is always there, and a dish counts when its ingredients do", () => {
  const kitchen = new Kitchen();
  const water = kitchen.neverStocked();
  const [soy, sesame] = [kitchen.product([500]), kitchen.product()];
  const [sauce, other] = [kitchen.dish(soy, sesame), kitchen.dish(soy)];
  const filled = kitchen.fill([part(1, [water, 100]), part(1, [sauce, 50], [other, 50])]);
  expect(filled.map((row) => row.picks)).toEqual([[water], [other]]);
  expect(filled[0]?.choices[0]).toMatchObject({ left: null, relies_on: "fresh" });
  expect(filled[1]?.choices.map((choice) => [choice.relies_on, choice.missing])).toEqual([["fresh", []], [null, [sesame]]]);
});

test("two foods of one part don't come from the same product", () => {
  const kitchen = new Kitchen();
  const [spinach, kale] = [kitchen.product([500]), kitchen.product([500])];
  const greens = kitchen.category(spinach);
  expect(kitchen.picks([optional(part(2, [spinach, 80], [greens, 80]))])[0]).toHaveLength(1);
  expect(kitchen.picks([optional(part(2, [spinach, 80], [greens, 80], [kale, 80]))])[0]).toContain(kale);
});

test("when there are too many combinations, every part still has its minimum", () => {
  const kitchen = new Kitchen();
  const [egg, tofu] = [kitchen.product([500]), kitchen.product([500])];
  expect(kitchen.fill([part(1, [egg, 100]), optional(part(1, [tofu, 100]))], new Map(), 0).map((row) => row.picks)).toEqual([[egg], []]);
});

test("the search fills as many parts as trying every combination does", () => {
  let seed = 7;
  const random = (below: number): number => {
    seed = (seed * 48_271) % 2_147_483_647;
    return seed % below;
  };
  for (let round = 0; round < 500; round += 1) {
    const kitchen = new Kitchen();
    const products = [0, 1, 2, 3].map(() => kitchen.product([random(4) * 50]));
    const parts = [0, 1, 2].map(() => part(1, ...products.filter(() => random(2) === 0).map((food): [FoodId, number] => [food, 50 + random(2) * 50])));
    const stock = kitchen.stock();
    const held = (food: FoodId): number => {
      const view = stock.get(food);
      return view?.status === "stocked" ? view.amount : 0;
    };
    // The parts are taken in order: one counts when it can be filled together with those counted before it.
    const canFill = (wanted: readonly BowlPart[], used: ReadonlyMap<FoodId, number>): boolean => {
      const [first, ...rest] = wanted;
      return first === undefined || first.choices.some((choice) => {
        const total = (used.get(choice.food) ?? 0) + choice.amount;
        return total <= held(choice.food) && canFill(rest, new Map([...used, [choice.food, total]]));
      });
    };
    const counted: BowlPart[] = [];
    for (const wanted of parts) {
      if (canFill([...counted, wanted], new Map())) {
        counted.push(wanted);
      }
    }
    const filled = kitchen.fill(parts.map(optional));
    expect(filled.filter((row) => row.picks.length === 1).map((row) => row.id)).toEqual(counted.map((row) => row.id));
    const used = new Map<FoodId, number>();
    for (const row of filled) {
      for (const food of row.picks) {
        used.set(food, (used.get(food) ?? 0) + (row.choices.find((choice) => choice.food === food)?.need ?? 0));
      }
    }
    expect([...used].every(([food, amount]) => amount <= held(food))).toBe(true);
  }
});
