// What recipes asks of stock, and nothing more (ERD section 4: recipes can use stock, and works without it).
// It is part of stock's contract interface, so the host can wire the real stock (or a client for it). Recipes
// never imports stock's code.
import type { Stock } from "@gramstock/stock-contract/api";

export type StockForRecipes = Pick<Stock, "availableMany" | "availableOn" | "planDeductions" | "effectiveShelfLife" | "setLeftoversShelfLife" | "householdSettings" | "checkUndoCook">;
