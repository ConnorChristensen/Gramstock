// Vitest runs the screens' tests: every `*.vitest.tsx` file in the web app and in the modules' ui packages.
// (Their names differ from `bun test`'s patterns, so the backend run leaves them alone.)
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "jsdom",
    include: ["../modules/*/ui/tests/**/*.vitest.{ts,tsx}", "tests/**/*.vitest.{ts,tsx}"],
  },
  // The workspace packages ship TypeScript source, with JSX in the screens.
  oxc: { jsx: { runtime: "automatic" } },
});
