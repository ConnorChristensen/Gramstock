// The one file inside a ZIP archive, as USDA's downloads are. Read here rather than with a library or the system's `unzip`,
// which not every machine has.
import { inflateRawSync } from "node:zlib";

const END_OF_DIRECTORY = 0x06054b50;
const DIRECTORY_ENTRY = 0x02014b50;

export function onlyFileOf(zip: Buffer): Buffer {
  const end = zip.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  if (end < 0 || zip.readUInt32LE(end) !== END_OF_DIRECTORY || zip.readUInt16LE(end + 10) !== 1) {
    throw new Error("not a ZIP archive of one file");
  }
  const entry = zip.readUInt32LE(end + 16);
  if (zip.readUInt32LE(entry) !== DIRECTORY_ENTRY) {
    throw new Error("the ZIP archive's directory can't be read");
  }
  const method = zip.readUInt16LE(entry + 10);
  const size = zip.readUInt32LE(entry + 20);
  const header = zip.readUInt32LE(entry + 42);
  const start = header + 30 + zip.readUInt16LE(header + 26) + zip.readUInt16LE(header + 28);
  const data = zip.subarray(start, start + size);
  if (method === 8) {
    return inflateRawSync(data);
  }
  if (method === 0) {
    return data;
  }
  throw new Error(`the ZIP archive uses compression method ${String(method)}`);
}
