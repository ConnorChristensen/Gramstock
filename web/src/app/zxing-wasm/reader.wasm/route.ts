// Serves the barcode reader's WebAssembly file from this app, so scanning on a phone without its own barcode detection (every iPhone
// browser) makes no request to a CDN (docs/reuse.md). The file comes from the installed zxing-wasm package, which is pinned. It is read
// from the package's folder by path, because the bundler would otherwise try to compile the file into the app instead of sending it;
// the app always runs from the `web/` folder, where `bun install` links the package.
import { readFile } from "node:fs/promises";
import { join } from "node:path";

export async function GET() {
  const bytes = await readFile(join(process.cwd(), "node_modules", "zxing-wasm", "dist", "reader", "zxing_reader.wasm"));
  return new Response(bytes, { headers: { "Content-Type": "application/wasm", "Cache-Control": "public, max-age=31536000, immutable" } });
}
