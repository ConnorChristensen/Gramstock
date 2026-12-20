// Fixture: a module importing the host. Forbidden (rule: module-does-not-use-apps).

import { host } from "../../../host/index.ts";

export const bad = host;
