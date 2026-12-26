// What the Claude Design project holds, worked out from its files: which picture each design becomes, which files it is drawn from, and
// a fingerprint of those, so that a design is drawn again only when something in it changed. Nothing here touches a disk or a browser.
import { createHash } from "node:crypto";
import { z } from "zod";

/** `canvas.json`: every design with its title, its page (a folder of pictures) and its size. Other fields are the editor's. */
const Canvas = z.object({
  pages: z.array(z.object({ id: z.string(), name: z.string() })),
  boards: z.record(z.string(), z.object({ page: z.string(), title: z.string(), w: z.number().int().positive(), h: z.number().int().positive() })),
});

/** `designs.json`: the fingerprint each committed picture was drawn from, by picture. */
export const Fingerprints = z.record(z.string(), z.string());
export type Fingerprints = z.infer<typeof Fingerprints>;

export interface Design {
  /** The file it is drawn from, such as `Plan.dc.html`. */
  readonly file: string;
  /** Its picture, such as `Desktop/Home.png`. */
  readonly picture: string;
  readonly width: number;
  readonly height: number;
}

const byName = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/** The designs in the order of their pictures. Refuses a file name or title that can't be a file here, and two designs with one picture. */
export function designsOf(canvas: unknown): Design[] {
  const { pages, boards } = Canvas.parse(canvas);
  const folders = new Map(pages.map((page) => [page.id, page.name]));
  const seen = new Map<string, string>();
  const designs = Object.entries(boards).map(([file, board]) => {
    const folder = folders.get(board.page);
    if (folder === undefined) {
      throw new Error(`${file} is on a page that canvas.json doesn't list: ${board.page}`);
    }
    if (!/^[\w-]+\.dc\.html$/u.test(file)) {
      throw new Error(`Not a design's file name: ${file}`);
    }
    for (const name of [folder, board.title]) {
      if (name.trim() !== name || name === "" || name.startsWith(".") || /[/\\:\p{Cc}]/u.test(name)) {
        throw new Error(`${file}: "${name}" can't be a file name. Rename it in Claude Design.`);
      }
    }
    const picture = `${folder}/${board.title}.png`;
    // The Mac's disk takes "Home.png" and "home.png" for one file.
    const other = seen.get(picture.toLowerCase());
    if (other !== undefined) {
      throw new Error(`${file} and ${other} are both called "${picture}". Rename one in Claude Design.`);
    }
    seen.set(picture.toLowerCase(), file);
    return { file, picture, width: board.w, height: board.h };
  });
  return designs.sort((a, b) => byName(a.picture, b.picture));
}

/** The files a design's markup draws other parts from: `<dc-import name="Week-Panel">` is `Week-Panel.dc.html`. */
export function partsOf(source: string): string[] {
  return [...new Set([...source.matchAll(/<dc-import\s[^>]*?\bname="([\w-]+)"/gu)].map((match) => `${match[1] ?? ""}.dc.html`))].sort(byName);
}

/** Every file a design is drawn from, itself and parts of parts included, in a fixed order. */
export function filesOf(file: string, sources: ReadonlyMap<string, string>): string[] {
  const found = new Set([file]);
  for (const each of found) {
    for (const part of partsOf(sources.get(each) ?? "")) {
      found.add(part);
    }
  }
  return [...found].sort(byName);
}

/** Changes when the design's size or any file it is drawn from does, a missing part turning up included. */
export function fingerprintOf(design: Design, sources: ReadonlyMap<string, string>): string {
  const files = filesOf(design.file, sources).map((file) => [file, sources.get(file) ?? null]);
  return createHash("sha256").update(JSON.stringify([design.file, design.width, design.height, files])).digest("hex");
}

/** Lists of at most `size`, in order. */
export function batchesOf(files: readonly string[], size: number): string[][] {
  return Array.from({ length: Math.ceil(files.length / size) }, (_, index) => files.slice(index * size, (index + 1) * size));
}

/** The project's files as Claude noted them from `list_files`: a line each, the file and the first 8 characters or more of its sha256. */
export function listingOf(text: string): Map<string, string> {
  const listing = new Map<string, string>();
  for (const line of text.split("\n").filter((each) => each.trim() !== "")) {
    const [, file, hash] = /^([\w-]+\.dc\.html|canvas\.json) ([0-9a-f]{8,64})$/u.exec(line.trim()) ?? [];
    if (file === undefined || hash === undefined || listing.has(file)) {
      throw new Error(`Not a line of a listing, or there twice: ${line}`);
    }
    listing.set(file, hash);
  }
  if (!listing.has("canvas.json")) {
    throw new Error("The listing has no canvas.json");
  }
  return listing;
}

/** Whether a file's text is the one the listing means. */
export function isListed(text: string, hash: string): boolean {
  return createHash("sha256").update(text).digest("hex").startsWith(hash);
}
