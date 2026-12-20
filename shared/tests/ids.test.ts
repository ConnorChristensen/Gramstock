// Tests of the branded ID types: runtime validation, newly made IDs, and (checked by the compiler,
// which fails on an unused `@ts-expect-error`) that one table's ID can't be used as another's.
import { expect, test } from "bun:test";
import { FoodId, newId, PackageId } from "../src/ids.ts";
import { uuidv7 } from "../src/uuid.ts";

function describeFood(_id: FoodId): void {}

test("newId makes an ID its own schema accepts", () => {
  const id = newId(FoodId);
  expect(FoodId.safeParse(id).success).toBe(true);
});

test("an ID parsed from a UUIDv7 string is accepted", () => {
  expect(FoodId.safeParse(uuidv7()).success).toBe(true);
});

test("a string that isn't a UUID is refused", () => {
  expect(FoodId.safeParse("not-an-id").success).toBe(false);
  expect(FoodId.safeParse("").success).toBe(false);
});

test("a UUID of another version is refused", () => {
  // A version 4 UUID.
  expect(FoodId.safeParse("3b241101-e2bb-4255-8caf-4136c566a962").success).toBe(false);
});

test("a PackageId can't be used where a FoodId belongs", () => {
  const packageId = newId(PackageId);
  // @ts-expect-error a PackageId is not a FoodId: this line must fail to compile
  describeFood(packageId);
  describeFood(newId(FoodId));
});

test("a plain string can't be used where a FoodId belongs", () => {
  // @ts-expect-error a bare string is not a FoodId: this line must fail to compile
  describeFood(uuidv7());
});
