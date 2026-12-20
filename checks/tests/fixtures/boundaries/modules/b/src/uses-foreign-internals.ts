// Fixture: module b importing module a's src. Forbidden (rule: module-uses-only-foreign-contracts).

import { internal } from "../../a/src/index.ts";

export const bad = internal;
