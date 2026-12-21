// Fixture: ui/ importing a module. Forbidden (rule: ui-is-a-leaf).

import { contract } from "../modules/a/contract/index.ts";

export const bad = contract;
