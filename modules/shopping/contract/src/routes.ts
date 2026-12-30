// The shopping HTTP API (ERD section 3): one oRPC contract, written before the code, mounted by the host under
// `/shopping`. Every refusal is a `ShoppingError` in the error's `data`, with the HTTP status of its kind.
import { oc } from "@orpc/contract";
import { z } from "zod";
import { ListEventsInput } from "@gramstock/shared/events";
import type { ShoppingError } from "./errors.ts";
import { ShoppingError as ShoppingErrorSchema } from "./errors.ts";
import { ShoppingEvent } from "./events.ts";
import { AddEntryInput, ClearTickedInput, EntryIdInput, UpdateEntryInput } from "./inputs.ts";
import { EntryWire } from "./wire.ts";

/** The version of the shopping API and events (semantic versioning; a breaking change needs a new major version). */
export const SHOPPING_CONTRACT_VERSION = "0.1.0";

/** The named refusals of the HTTP API, each carrying a `ShoppingError`. */
export const shoppingRefusals = {
  BAD_REQUEST: { status: 400, data: ShoppingErrorSchema },
  FORBIDDEN: { status: 403, data: ShoppingErrorSchema },
  NOT_FOUND: { status: 404, data: ShoppingErrorSchema },
  CONFLICT: { status: 409, data: ShoppingErrorSchema },
  REFUSED: { status: 422, data: ShoppingErrorSchema },
} as const;

/** Which named refusal carries a `ShoppingError`. A new code fails to compile until it is placed. */
export function refusalNameOf(error: ShoppingError): keyof typeof shoppingRefusals {
  switch (error.code) {
    case "invalid_input":
    case "invalid_amount":
      return "BAD_REQUEST";
    case "permission_denied":
      return "FORBIDDEN";
    case "entry_not_found":
    case "food_not_found":
      return "NOT_FOUND";
    case "id_in_use":
    case "changed_since_read":
      return "CONFLICT";
    case "food_archived":
    case "food_not_stocked":
      return "REFUSED";
  }
}

const procedure = oc.errors(shoppingRefusals);
const tags = ["shopping"];

export const shoppingContract = {
  listEntries: procedure.route({ method: "GET", path: "/entries", tags, summary: "What is on the list, ticked or not, the longest there first (G1)." }).output(z.array(EntryWire)),
  addEntry: procedure
    .route({ method: "POST", path: "/entries", tags, summary: "Add a food with an optional amount, or free text (G4). Repeat-safe: the caller chooses the ID." })
    .input(AddEntryInput)
    .output(EntryWire),
  updateEntry: procedure
    .route({ method: "PUT", path: "/entries/{id}", tags, summary: "Change a food's amount or a free entry's words. Refused with changed_since_read if it changed after expected_updated_at." })
    .input(UpdateEntryInput)
    .output(EntryWire),
  tickEntry: procedure.route({ method: "POST", path: "/entries/{id}/tick", tags, summary: "Tick an entry off (G5). The first tick is kept." }).input(EntryIdInput).output(EntryWire),
  untickEntry: procedure.route({ method: "POST", path: "/entries/{id}/untick", tags, summary: "Take a tick off again." }).input(EntryIdInput).output(EntryWire),
  removeEntry: procedure.route({ method: "DELETE", path: "/entries/{id}", tags, summary: "Take an entry off the list. Repeat-safe." }).input(EntryIdInput).output(z.null()),
  clearTicked: procedure.route({ method: "POST", path: "/clear-ticked", tags, summary: "Remove those of these entries that are ticked. Repeat-safe." }).input(ClearTickedInput).output(z.null()),
  listEvents: procedure
    .route({ method: "GET", path: "/events", tags, summary: "The events after one, oldest first (ERD section 12)." })
    .input(ListEventsInput)
    .output(z.array(ShoppingEvent)),
};
