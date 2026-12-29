// `bun run usda:download`: downloads the pinned Foundation Foods release from USDA FoodData Central (public domain, CC0; no
// API key) and writes it to the local database the food form searches. A newer release is pinned here, with its checksum.
import { createHash } from "node:crypto";
import { readRelease } from "../src/release.ts";
import { writeDatabase } from "./write-database.ts";
import { onlyFileOf } from "./zip.ts";

/** Listed on https://fdc.nal.usda.gov/download-datasets, the newest on 2026-12-29. */
const RELEASE = "2026-10-29";
const URL = `https://fdc.nal.usda.gov/fdc-datasets/FoodData_Central_foundation_food_json_${RELEASE}.zip`;
const SHA256 = "dd414cc9f1a132626bad354ef6655972c78b44aff14f16114dc899708663c579";

const setting = Bun.env["GRAMSTOCK_USDA_DATABASE_URL"] || "file:./usda-fdc.sqlite";
if (!/^file:.+$/u.test(setting)) {
  throw new Error("GRAMSTOCK_USDA_DATABASE_URL must be file:<path>");
}
const path = setting.slice("file:".length);

const response = await fetch(URL);
if (!response.ok) {
  throw new Error(`${URL} answered ${String(response.status)}`);
}
const zip = Buffer.from(await response.arrayBuffer());
const sum = createHash("sha256").update(zip).digest("hex");
if (sum !== SHA256) {
  throw new Error(`the download is not the pinned release: its SHA-256 is ${sum}, not ${SHA256}`);
}
const json: unknown = JSON.parse(onlyFileOf(zip).toString("utf8"));
const foods = readRelease(json);
writeDatabase(path, RELEASE, foods);
console.log(`USDA Foundation Foods ${RELEASE}: ${String(foods.length)} foods written to ${path}`);
