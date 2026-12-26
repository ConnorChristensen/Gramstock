// `bun run designs`: turns the files of the Claude Design project into the pictures of web/docs/design/, drawing only what changed.
// How to run it is in web/docs/design/README.md.
//
//   bun run designs needed                      which files to download, compared with the copies in web/docs/design/html/
//   bun run designs draw <download> [--all]     draws what changed; --all draws every design again
//
// Both read web/docs/design/html/listing.txt, and trust no file whose hash isn't the one listed there.
import { mkdir, readdir, rm } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { chromium } from "@playwright/test";
import { batchesOf, designsOf, fingerprintOf, Fingerprints, isListed, listingOf } from "./catalogue.ts";
import { draw } from "./draw.ts";

/** One download may hold 32 files and 4 MB; the largest designs are about 160 kB. */
const BATCH = 25;
const AT_ONCE = 6;
/** What makes a design's markup draw. Designs ask for it as support.js. Its hash isn't listed, so it is downloaded every time. */
const RUNTIME = "artifact-type/dc-runtime.js";

const target = join(import.meta.dir, "..", "..", "web", "docs", "design");
const copies = join(target, "html");

const { values, positionals } = parseArgs({ args: Bun.argv.slice(2), allowPositionals: true, options: { all: { type: "boolean", default: false } } });
const [command, download] = positionals;
if (command === "needed" && positionals.length === 1) {
  const { missing } = await read([copies]);
  for (const batch of batchesOf([RUNTIME, ...missing.map((file) => `project/${file}`)], BATCH)) {
    console.log(JSON.stringify(batch));
  }
} else if (command === "draw" && download !== undefined && positionals.length === 2) {
  await update(resolve(download));
} else {
  console.error("Usage: bun run designs needed | draw <download folder> [--all]");
  process.exitCode = 2;
}

/** Each listed file's text from the first folder that has that very version of it. */
async function read(folders: readonly string[]): Promise<{ sources: Map<string, string>; missing: string[] }> {
  const sources = new Map<string, string>();
  const missing: string[] = [];
  for (const [name, hash] of listingOf(await Bun.file(join(copies, "listing.txt")).text())) {
    for (const folder of folders) {
      const file = Bun.file(join(folder, name));
      const text = (await file.exists()) ? await file.text() : null;
      if (text !== null && isListed(text, hash)) {
        sources.set(name, text);
        break;
      }
    }
    if (!sources.has(name)) {
      missing.push(name);
    }
  }
  return { sources, missing: missing.sort() };
}

async function update(from: string): Promise<void> {
  const { sources, missing } = await read([join(from, "project"), copies]);
  if (missing.length > 0) {
    throw new Error(`Nothing is changed: not downloaded, or not the version listed: ${missing.join(", ")}`);
  }
  const canvas: unknown = JSON.parse(sources.get("canvas.json") ?? "");
  const designs = designsOf(canvas);
  if (designs.length === 0) {
    throw new Error("Nothing is changed: canvas.json lists no designs");
  }
  const gone = designs.filter((design) => !sources.has(design.file)).map((design) => design.file);
  if (gone.length > 0) {
    throw new Error(`Nothing is changed: canvas.json has designs that the listing lacks: ${gone.join(", ")}`);
  }
  const runtime = await Bun.file(join(from, RUNTIME)).text();
  const files = new Map([...sources, ["support.js", runtime]]);

  const list = Bun.file(join(target, "designs.json"));
  const before = (await list.exists()) ? Fingerprints.parse(await list.json()) : {};
  const after = new Map<string, string>();
  const report = { added: new Array<string>(), changed: new Array<string>(), removed: new Array<string>(), broken: new Array<string>() };
  let drawn = 0;

  const waiting = [...designs];
  const browser = await chromium.launch({ args: ["--force-color-profile=srgb", "--disable-lcd-text"] });
  const work = async (): Promise<void> => {
    for (let design = waiting.shift(); design !== undefined; design = waiting.shift()) {
      const { picture } = design;
      const old = Bun.file(join(target, picture));
      const exists = await old.exists();
      const fingerprint = fingerprintOf(design, sources);
      if (!values.all && exists && before[picture] === fingerprint) {
        after.set(picture, fingerprint);
        continue;
      }
      drawn += 1;
      const drawing = await draw(browser, design, files);
      if ("problem" in drawing) {
        // The old picture stays, with its old fingerprint, so the next run tries again.
        report.broken.push(`${picture} (${design.file}): ${drawing.problem}`);
        const previous = before[picture];
        if (previous !== undefined) {
          after.set(picture, previous);
        }
        continue;
      }
      after.set(picture, fingerprint);
      if (!exists || !drawing.png.equals(await old.bytes())) {
        await mkdir(dirname(join(target, picture)), { recursive: true });
        await Bun.write(join(target, picture), drawing.png);
        (exists ? report.changed : report.added).push(picture);
      }
    }
  };
  try {
    await Promise.all(Array.from({ length: AT_ONCE }, work));
  } finally {
    await browser.close();
  }

  const wanted = new Set(designs.map((design) => design.picture.normalize("NFC")));
  for (const folder of new Set([...Object.keys(before), ...wanted].map((picture) => dirname(picture)))) {
    const names = await readdir(join(target, folder)).catch(() => []);
    for (const picture of names.filter((name) => name.endsWith(".png")).map((name) => `${folder}/${name}`)) {
      if (!wanted.has(picture.normalize("NFC"))) {
        await rm(join(target, picture));
        report.removed.push(picture);
      }
    }
  }
  await Bun.write(list, `${JSON.stringify(Object.fromEntries([...after].sort(([a], [b]) => (a < b ? -1 : 1))), null, 2)}\n`);

  // The next run downloads only what differs from these, and agents read them for exact words and markup.
  for (const name of await readdir(copies)) {
    if (name.endsWith(".dc.html") && !sources.has(name)) {
      await rm(join(copies, name));
    }
  }
  for (const [name, text] of files) {
    await Bun.write(join(copies, name), text);
  }

  console.log(`${String(designs.length)} designs: ${String(drawn)} drawn, ${String(designs.length - drawn)} the same as last time.`);
  for (const [what, pictures] of Object.entries(report)) {
    for (const picture of pictures.sort()) {
      console.log(`${what}: ${picture}`);
    }
  }
  if (report.broken.length > 0) {
    process.exitCode = 1;
  }
}
