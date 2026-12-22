// Fixture: a source adapter importing a module. Forbidden (rule: source-uses-only-shared): a source only suggests, and what it suggests crosses in `shared/`.

import { contract } from "../../modules/a/contract/index.ts";

export const bad = contract;
