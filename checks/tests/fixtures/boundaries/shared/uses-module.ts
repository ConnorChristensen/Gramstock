// Fixture: shared/ importing a module. Forbidden (rule: shared-is-a-leaf).

import { contract } from "../modules/a/contract/index.ts";

export const bad = contract;
