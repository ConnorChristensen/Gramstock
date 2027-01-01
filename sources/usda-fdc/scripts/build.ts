// `bun run usda:download`: downloads the pinned releases of Foundation Foods and SR Legacy from USDA FoodData Central (public
// domain, CC0; no API key) and writes them to the local database the food form searches. A newer release of Foundation Foods is
// pinned here, with its checksum; SR Legacy is final.
import { createHash } from "node:crypto";
import { readRelease, type UsdaDataSet, type UsdaRelease } from "../src/release.ts";
import { writeDatabase } from "./write-database.ts";
import { onlyFileOf } from "./zip.ts";

interface Pinned {
  readonly data_set: UsdaDataSet;
  readonly name: string;
  readonly release: string;
  readonly url: string;
  readonly sha256: string;
}

/** Listed on https://fdc.nal.usda.gov/download-datasets, the newest of each on 2026-12-29. */
const PINNED: readonly Pinned[] = [
  {
    data_set: "foundation",
    name: "Foundation Foods",
    release: "2026-10-29",
    url: "https://fdc.nal.usda.gov/fdc-datasets/FoodData_Central_foundation_food_json_2026-10-29.zip",
    sha256: "dd414cc9f1a132626bad354ef6655972c78b44aff14f16114dc899708663c579",
  },
  {
    data_set: "sr_legacy",
    name: "SR Legacy",
    release: "2018-04",
    url: "https://fdc.nal.usda.gov/fdc-datasets/FoodData_Central_sr_legacy_food_json_2018-04.zip",
    sha256: "0fe8ae486a2c8eb42cb96413f058deb51863a46c8fb8eeb4b1fb45006dd338ef",
  },
];

const setting = Bun.env["GRAMSTOCK_USDA_DATABASE_URL"] || "file:./usda-fdc.sqlite";
if (!/^file:.+$/u.test(setting)) {
  throw new Error("GRAMSTOCK_USDA_DATABASE_URL must be file:<path>");
}
const path = setting.slice("file:".length);

async function download({ data_set, name, release, url, sha256 }: Pinned): Promise<UsdaRelease> {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`${url} answered ${String(response.status)}`);
  }
  const zip = Buffer.from(await response.arrayBuffer());
  const sum = createHash("sha256").update(zip).digest("hex");
  if (sum !== sha256) {
    throw new Error(`the download of ${name} is not the pinned release: its SHA-256 is ${sum}, not ${sha256}`);
  }
  const json: unknown = JSON.parse(onlyFileOf(zip).toString("utf8"));
  const foods = readRelease(json);
  console.log(`USDA ${name} ${release}: ${String(foods.length)} foods`);
  return { data_set, release, foods };
}

const releases: UsdaRelease[] = [];
for (const pinned of PINNED) {
  releases.push(await download(pinned));
}
writeDatabase(path, releases);
console.log(`written to ${path}`);
