// What shopping asks of stock, where stock is installed (ERD section 4): whether a food is never stocked (B9a).
import type { Stock } from "@gramstock/stock-contract/api";

export type StockForShopping = Pick<Stock, "available">;
