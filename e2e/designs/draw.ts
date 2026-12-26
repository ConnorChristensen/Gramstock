// Draws one design in a browser, the same way every time: the clock, language and time zone are fixed, nothing moves, nothing is fetched
// from the network, and the picture is taken once two in a row are the same.
import type { Browser } from "@playwright/test";
import type { Design } from "./catalogue.ts";

/** Never looked up: every request is answered from the files. */
const ORIGIN = "http://designs.invalid";
const TRIES = 60;

export type Drawing = { readonly png: Buffer } | { readonly problem: string };

export async function draw(browser: Browser, design: Design, files: ReadonlyMap<string, string>): Promise<Drawing> {
  const context = await browser.newContext({
    viewport: { width: design.width, height: design.height },
    deviceScaleFactor: 2,
    locale: "en-GB",
    timezoneId: "UTC",
    colorScheme: "light",
    reducedMotion: "reduce",
    serviceWorkers: "block",
  });
  try {
    const page = await context.newPage();
    await page.clock.setFixedTime(new Date("2026-01-01T12:00:00Z"));
    const problems = new Set<string>();
    page.on("pageerror", (error) => problems.add(error.message));
    await context.route("**/*", async (route) => {
      const url = new URL(route.request().url());
      const name = decodeURIComponent(url.pathname.slice(1));
      const body = url.origin === ORIGIN ? files.get(name) : undefined;
      if (body === undefined) {
        problems.add(url.origin === ORIGIN ? `it uses ${name}, which isn't there` : `it asks the network for ${url.href}`);
        await route.fulfill({ status: 404, body: "" });
        return;
      }
      await route.fulfill({ status: 200, contentType: name.endsWith(".js") ? "text/javascript" : "text/html; charset=utf-8", body });
    });
    await page.goto(`${ORIGIN}/${design.file}`);

    let last: Uint8Array = new Uint8Array();
    let height = design.height;
    for (let attempt = 0; attempt < TRIES; attempt += 1) {
      await page.waitForTimeout(150);
      const state = await page.evaluate(async () => {
        await document.fonts.ready;
        const text = document.body.innerText;
        return { drawn: text.trim() !== "" && !text.includes("{{"), height: document.documentElement.scrollHeight };
      });
      if (problems.size > 0) {
        return { problem: [...problems].join("; ") };
      }
      if (!state.drawn) {
        continue;
      }
      // As tall as what it holds, so that nothing is cut off and a panel over the page covers all of it. It only grows.
      if (state.height > height) {
        height = state.height;
        await page.setViewportSize({ width: design.width, height });
        last = new Uint8Array();
        continue;
      }
      const png = await page.screenshot({ animations: "disabled", caret: "hide" });
      if (png.equals(last)) {
        return { png };
      }
      last = png;
    }
    return { problem: "it never settled into one picture" };
  } finally {
    await context.close();
  }
}
