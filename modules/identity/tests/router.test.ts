// The HTTP API at the contract: the router called through a typed in-process client, outputs checked by their
// schemas. Paths and statuses over HTTP are tested in the host.
import { expect, test } from "bun:test";
import { createRouterClient, ORPCError } from "@orpc/server";
import { IdentityError } from "@gramstock/identity-contract/errors";
import { newId, PersonId } from "@gramstock/shared/ids";
import { createIdentityRouter, refuseInvalidInput } from "../src/router.ts";
import { newFixture } from "./support.ts";

test("people are added and listed, and a refusal carries its status and code", async () => {
  const fixture = await newFixture();
  const client = createRouterClient(createIdentityRouter(fixture.identity), { context: { request: fixture.home }, interceptors: [refuseInvalidInput] });
  const added = await client.addPerson({ id: newId(PersonId), display_name: "Test Sam" });
  expect((await client.listPeople({})).map((person) => String(person.display_name))).toEqual(["Test Organiser", "Test Sam"]);
  expect<string>((await client.getHousehold()).name).toBe("Test House");

  const refused = async (work: () => Promise<unknown>) => {
    try {
      await work();
    } catch (error) {
      if (error instanceof ORPCError && error.defined) {
        return { status: error.status, error: IdentityError.parse(error.data) };
      }
      throw error;
    }
    return expect.unreachable("not refused");
  };
  expect(await refused(() => client.addPerson({ id: newId(PersonId), display_name: "test sam" }))).toEqual({ status: 409, error: { code: "name_in_use", person_id: added.id } });
  expect(await refused(() => client.addPerson({ id: newId(PersonId), display_name: "" }))).toEqual({ status: 400, error: { code: "invalid_input", field: "display_name", reason: "too_small" } });
});
