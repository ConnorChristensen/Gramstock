// The HTTP API at the contract: the router called through a typed in-process client, outputs checked by their
// schemas. Paths and statuses over HTTP are tested in the host.
import { expect, test } from "bun:test";
import { createRouterClient, ORPCError } from "@orpc/server";
import { newId, ShoppingEntryId } from "@gramstock/shared/ids";
import { ShoppingError } from "@gramstock/shopping-contract/errors";
import { createShoppingRouter, refuseInvalidInput } from "../src/router.ts";
import { newFixture } from "./support.ts";

test("entries are added and listed with amounts in g, and a refusal carries its status and code", async () => {
  const fixture = newFixture();
  const client = createRouterClient(createShoppingRouter(fixture.shopping), { context: { request: fixture.home }, interceptors: [refuseInvalidInput] });
  const id = newId(ShoppingEntryId);
  await client.addEntry({ id, food_id: fixture.food("Test Onions"), amount: 1.5 });
  expect((await client.listEntries()).map((row) => row.amount)).toEqual([1.5]);
  expect(await client.removeEntry({ id })).toBeNull();
  try {
    await client.tickEntry({ id });
    expect.unreachable("not refused");
  } catch (error) {
    if (!(error instanceof ORPCError && error.defined)) {
      throw error;
    }
    expect({ status: error.status, error: ShoppingError.parse(error.data) }).toEqual({ status: 404, error: { code: "entry_not_found", entry_id: id } });
  }
});
