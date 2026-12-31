// One distinct ID type per table (ERD section 11): a FoodId can't be passed where a PackageId belongs,
// though both are UUIDv7 underneath. Each is a Zod schema (validates at runtime) whose inferred type is
// branded (checked at build time). Only tables of the first slice exist so far; others are added
// with their module.
import { z } from "zod";
import { uuidv7 } from "./uuid.ts";

export const UserId = z.uuidv7().brand<"UserId">();
export type UserId = z.infer<typeof UserId>;

export const HouseholdId = z.uuidv7().brand<"HouseholdId">();
export type HouseholdId = z.infer<typeof HouseholdId>;

export const PersonId = z.uuidv7().brand<"PersonId">();
export type PersonId = z.infer<typeof PersonId>;

export const SessionId = z.uuidv7().brand<"SessionId">();
export type SessionId = z.infer<typeof SessionId>;

export const CredentialId = z.uuidv7().brand<"CredentialId">();
export type CredentialId = z.infer<typeof CredentialId>;

export const InviteId = z.uuidv7().brand<"InviteId">();
export type InviteId = z.infer<typeof InviteId>;

export const FoodId = z.uuidv7().brand<"FoodId">();
export type FoodId = z.infer<typeof FoodId>;

export const ExternalRefId = z.uuidv7().brand<"ExternalRefId">();
export type ExternalRefId = z.infer<typeof ExternalRefId>;

export const PackageId = z.uuidv7().brand<"PackageId">();
export type PackageId = z.infer<typeof PackageId>;

export const MovementId = z.uuidv7().brand<"MovementId">();
export type MovementId = z.infer<typeof MovementId>;

export const UnknownScanId = z.uuidv7().brand<"UnknownScanId">();
export type UnknownScanId = z.infer<typeof UnknownScanId>;

export const RecipeId = z.uuidv7().brand<"RecipeId">();
export type RecipeId = z.infer<typeof RecipeId>;

export const RecipeStepId = z.uuidv7().brand<"RecipeStepId">();
export type RecipeStepId = z.infer<typeof RecipeStepId>;

export const RecipeIngredientId = z.uuidv7().brand<"RecipeIngredientId">();
export type RecipeIngredientId = z.infer<typeof RecipeIngredientId>;

export const RecipeTemplateId = z.uuidv7().brand<"RecipeTemplateId">();
export type RecipeTemplateId = z.infer<typeof RecipeTemplateId>;

export const RecipeTemplatePartId = z.uuidv7().brand<"RecipeTemplatePartId">();
export type RecipeTemplatePartId = z.infer<typeof RecipeTemplatePartId>;

export const TargetId = z.uuidv7().brand<"TargetId">();
export type TargetId = z.infer<typeof TargetId>;

export const SnapshotDishId = z.uuidv7().brand<"SnapshotDishId">();
export type SnapshotDishId = z.infer<typeof SnapshotDishId>;

export const CookId = z.uuidv7().brand<"CookId">();
export type CookId = z.infer<typeof CookId>;
export const ShelfLifeId = z.uuidv7().brand<"ShelfLifeId">();
export type ShelfLifeId = z.infer<typeof ShelfLifeId>;

export const MealSlotId = z.uuidv7().brand<"MealSlotId">();
export type MealSlotId = z.infer<typeof MealSlotId>;

export const PlanEntryId = z.uuidv7().brand<"PlanEntryId">();
export type PlanEntryId = z.infer<typeof PlanEntryId>;

export const PlanDishId = z.uuidv7().brand<"PlanDishId">();
export type PlanDishId = z.infer<typeof PlanDishId>;

export const ShortfallId = z.uuidv7().brand<"ShortfallId">();
export type ShortfallId = z.infer<typeof ShortfallId>;
export const KeepStockedId = z.uuidv7().brand<"KeepStockedId">();
export type KeepStockedId = z.infer<typeof KeepStockedId>;
export const ShoppingEntryId = z.uuidv7().brand<"ShoppingEntryId">();
export type ShoppingEntryId = z.infer<typeof ShoppingEntryId>;

export const EventId = z.uuidv7().brand<"EventId">();
export type EventId = z.infer<typeof EventId>;

/** Makes a new ID of the given type: `newId(FoodId)`. */
export function newId<Schema extends z.ZodType<string>>(schema: Schema): z.output<Schema> {
  return schema.parse(uuidv7());
}
