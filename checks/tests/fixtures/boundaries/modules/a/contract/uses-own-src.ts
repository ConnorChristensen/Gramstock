// Fixture: a contract importing its own module's src. Forbidden (rule: contract-is-standalone).

import { internal } from "../src/index.ts";

export const bad = internal;
