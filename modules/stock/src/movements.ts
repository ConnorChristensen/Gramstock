// Movements (D ERD): the log every change to a package writes, and the repeat-safety they give. An action
// on a package carries a movement ID chosen by the caller: sending the same action again finds that
// movement and changes nothing, and the same ID used for anything else is refused (ERD rule 6.8).
import type { DateOrigin, MovementKind, MovementRecord, PackageAmount } from "@gramstock/stock-contract/records";
import type { StockTransaction } from "@gramstock/stock-contract/storage";
import type { LocalDate, Timestamp } from "@gramstock/shared/dates";
import type { CookId, MovementId, PackageId } from "@gramstock/shared/ids";
import type { RequestContext } from "@gramstock/shared/request-context";
import { fail } from "./support.ts";

/** A movement of `kind` on a package, made by the person in the context at `stamp`. */
export function movementOf(
  context: RequestContext,
  stamp: Timestamp,
  movement: {
    readonly id: MovementId;
    readonly package_id: PackageId;
    readonly kind: MovementKind;
    readonly amount?: PackageAmount | null;
    readonly previous_date?: LocalDate | null;
    readonly previous_date_origin?: DateOrigin | null;
    readonly cook_id?: CookId | null;
    readonly reverses_id?: MovementId | null;
  },
): MovementRecord {
  return {
    id: movement.id,
    package_id: movement.package_id,
    kind: movement.kind,
    reverses_id: movement.reverses_id ?? null,
    cook_id: movement.cook_id ?? null,
    amount: movement.amount ?? null,
    person_id: context.person,
    occurred_at: stamp,
    previous_date: movement.previous_date ?? null,
    previous_date_origin: movement.previous_date_origin ?? null,
    created_at: stamp,
    updated_at: stamp,
  };
}

/**
 * The movement with this ID if it is the one this action made earlier (`isSame` says whether it is),
 * null if the ID is new. An ID used by any other movement is refused.
 */
export async function earlierMovement(
  tx: StockTransaction,
  id: MovementId,
  isSame: (movement: MovementRecord) => boolean,
): Promise<MovementRecord | null> {
  const existing = await tx.getMovement(id);
  if (existing === null) {
    return null;
  }
  return isSame(existing) ? existing : fail({ code: "movement_id_in_use", movement_id: id });
}
