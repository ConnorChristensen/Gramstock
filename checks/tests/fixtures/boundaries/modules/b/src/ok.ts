// Fixture: module b importing module a's contract. Allowed; must not be reported.

import { contract } from "../../a/contract/index.ts";

export const ok = contract;
