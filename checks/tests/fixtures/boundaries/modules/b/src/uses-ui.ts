// Fixture: a module's logic importing the shared ui/. Forbidden (rule: only-module-screens-use-ui).

import { button } from "../../../ui/button.ts";

export const bad = button;
