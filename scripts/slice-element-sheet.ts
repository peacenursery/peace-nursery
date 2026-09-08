import { promises as fs } from "node:fs";
import path from "node:path";
import sharp, { type OverlayOptions } from "sharp";

/**
 * Slices a sheet of nature elements into individually named, transparent PNGs.
 *
 * The stock sheets in `public/assets` (elements.png, elements-2.png) pack ~30
 * plants, leaves, flowers and ground pieces onto one green canvas. They already
 * carry a clean anti-aliased alpha matte — the green is only in the RGB
 * channels — so this script never has to key anything out. It finds each
 * element as a connected region of that matte, crops it, and writes it under a
 * name a human (or an agent picking art) can read.
 *
 * Edge quality is the whole point, so three rules hold throughout:
 *
 *   1. The binary mask is used ONLY to group pixels into elements. The alpha
 *      that ships is the source's own soft matte — binarising it, or eroding
 *      it, is what produces stair-stepped edges.
 *   2. The region is grown a few pixels so the anti-aliased rim survives the
 *      crop, then clipped against neighbouring elements so nothing bleeds in.
 *   3. Interior colour is pushed outward into the translucent rim (colour
 *      extension), so compositing over a non-green background shows no fringe.
 *
 * Output is lossless RGBA PNG. Never palette-encode these: a palette quantises
 * alpha into a handful of steps and the edges go jagged again.
 *
 * ## Workflow for a new sheet
 *
 *   1. Drop the sheet in `public/assets`, add an entry to
 *      `scripts/element-sheets.json` with a `tag` and `source` and no names.
 *   2. `npx tsx scripts/slice-element-sheet.ts --survey <tag>`
 *      Writes numbered crops plus a numbered contact sheet to `.element-survey/`
 *      and prints the box table. Open the contact sheet.
 *   3. Two elements came out as one? Add a `split` (`"18:x:243"` cuts element 18
 *      at x=243; `y` works the same; `"12:x:200|400"` cuts twice). One element
 *      came out as two? Add a `merge` (`"12+13"`). Indices are 1-based and
 *      re-number after each change, so re-survey after every edit.
 *   4. Fill in `names` — `{ "<index>": { "name", "description", "tags" } }`.
 *      The name becomes the filename, so make it say what the thing is.
 *   5. `npx tsx scripts/slice-element-sheet.ts --write` regenerates the whole
 *      output directory and its `manifest.json`.
 *
 * Run: npx tsx scripts/slice-element-sheet.ts --survey e1
 *      npx tsx scripts/slice-element-sheet.ts --write
 *      npx tsx scripts/slice-element-sheet.ts --write --sheet e2
 *
 * Needs `sharp`, which Next installs for image optimisation. If it ever goes
 * missing: bun add -d sharp
 */

type NameEntry = {
  name: string;
  description: string;
  tags: string[];
};

type SheetConfig = {
  tag: string;
  source: string;
  /** 1-based element indices to fuse, e.g. "12+13". Applied before splits. */
  merge?: string[];
  /** 1-based cuts, e.g. "18:x:243" or "12:x:200|400". Applied after merges. */
  split?: string[];
  /** Keyed by the 1-based index the survey printed. */
  names?: Record<string, NameEntry>;
};

type Config = {
  outDir: string;
  /** Alpha at or below this reads as background; at or above `alphaHigh` reads as solid. */
  alphaLow?: number;
  alphaHigh?: number;
  /** Regions smaller than this many pixels are dropped as speckle. */
  minArea?: number;
  sheets: SheetConfig[];
};

type Component = {
  ids: number[];
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  pixels: number[];
  area: number;
};

type ManifestEntry = {
  file: string;
  name: string;
  description: string;
  tags: string[];
  width: number;
  height: number;
  bytes: number;
  source: string;
};

const ROOT = path.resolve(import.meta.dirname, "..");
const CONFIG_PATH = path.join(ROOT, "scripts", "element-sheets.json");
const SURVEY_DIR = path.join(ROOT, ".element-survey");

/** Mask threshold for grouping only — never for the alpha that ships. */
const GROUP_THRESHOLD = 96;
/** Closes pinholes so one plant stays one region. */
const CLOSE_RADIUS = 2;
/** Keeps the soft rim inside the region. */
const REGION_DILATE = 3;
/** Crop margin around the region's bounding box. */
const PAD = 3;
/** Colour-extension passes; 6 covers a rim a few pixels deep. */
const DEFRINGE_PASSES = 6;

/** Separable max (dilate) / min (erode) filter over a 0/1 mask. */
function morph(
  src: Uint8Array,
  width: number,
  height: number,
  radius: number,
  mode: "dilate" | "erode",
): Uint8Array {
  if (radius <= 0) return src;
  const pick =
    mode === "dilate"
      ? (a: number, b: number) => (b > a ? b : a)
      : (a: number, b: number) => (b < a ? b : a);
  const tmp = new Uint8Array(width * height);
  const out = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let v = src[y * width + x];
      for (let d = -radius; d <= radius; d++) {
        const xx = x + d;
        if (xx < 0 || xx >= width) continue;
        v = pick(v, src[y * width + xx]);
      }
      tmp[y * width + x] = v;
    }
  }
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let v = tmp[y * width + x];
      for (let d = -radius; d <= radius; d++) {
        const yy = y + d;
        if (yy < 0 || yy >= height) continue;
        v = pick(v, tmp[yy * width + x]);
      }
      out[y * width + x] = v;
    }
  }
  return out;
}

/** Flood-fills 4-connected regions and returns them plus the label map. */
function labelRegions(mask: Uint8Array, width: number, height: number) {
  const labels = new Int32Array(width * height).fill(-1);
  const components: Component[] = [];
  const stack: number[] = [];

  for (let seed = 0; seed < width * height; seed++) {
    if (!mask[seed] || labels[seed] >= 0) continue;
    const id = components.length;
    const component: Component = {
      ids: [id],
      x0: width,
      y0: height,
      x1: -1,
      y1: -1,
      pixels: [],
      area: 0,
    };
    labels[seed] = id;
    stack.push(seed);
    while (stack.length) {
      const i = stack.pop() as number;
      const x = i % width;
      const y = (i / width) | 0;
      component.pixels.push(i);
      if (x < component.x0) component.x0 = x;
      if (x > component.x1) component.x1 = x;
      if (y < component.y0) component.y0 = y;
      if (y > component.y1) component.y1 = y;
      if (x > 0 && mask[i - 1] && labels[i - 1] < 0) {
        labels[i - 1] = id;
        stack.push(i - 1);
      }
      if (x < width - 1 && mask[i + 1] && labels[i + 1] < 0) {
        labels[i + 1] = id;
        stack.push(i + 1);
      }
      if (y > 0 && mask[i - width] && labels[i - width] < 0) {
        labels[i - width] = id;
        stack.push(i - width);
      }
      if (y < height - 1 && mask[i + width] && labels[i + width] < 0) {
        labels[i + width] = id;
        stack.push(i + width);
      }
    }
    component.area = component.pixels.length;
    components.push(component);
  }
  return { labels, components };
}

/** Reading order: top to bottom, then left to right. */
function sortComponents(components: Component[]): Component[] {
  return components.sort((a, b) => (a.y0 === b.y0 ? a.x0 - b.x0 : a.y0 - b.y0));
}

function boundsOf(pixels: number[], width: number) {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -1;
  let y1 = -1;
  for (const i of pixels) {
    const x = i % width;
    const y = (i / width) | 0;
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (y < y0) y0 = y;
    if (y > y1) y1 = y;
  }
  return { x0, y0, x1, y1 };
}

function applyMerges(components: Component[], specs: string[], width: number): Component[] {
  if (!specs.length) return components;
  const used = new Set<number>();
  const merged: Component[] = [];

  for (const spec of specs) {
    const indices = spec.split("+").map((n) => Number(n.trim()));
    const group = indices.map((index) => {
      const component = components[index - 1];
      if (!component) throw new Error(`merge "${spec}" points at element ${index}, which does not exist`);
      used.add(index);
      return component;
    });
    const pixels = group.flatMap((c) => c.pixels);
    merged.push({
      ids: group.flatMap((c) => c.ids),
      ...boundsOf(pixels, width),
      pixels,
      area: pixels.length,
    });
  }
  components.forEach((component, i) => {
    if (!used.has(i + 1)) merged.push(component);
  });
  return sortComponents(merged);
}

function applySplits(
  components: Component[],
  specs: string[],
  width: number,
  minArea: number,
): Component[] {
  if (!specs.length) return components;
  const parsed = specs.map((spec) => {
    const [index, axis, cuts] = spec.split(":");
    if (axis !== "x" && axis !== "y") throw new Error(`split "${spec}" needs axis x or y`);
    return { index: Number(index), axis, cuts: cuts.split("|").map(Number) };
  });

  const next: Component[] = [];
  components.forEach((component, i) => {
    const spec = parsed.find((s) => s.index === i + 1);
    if (!spec) {
      next.push(component);
      return;
    }
    const bands: number[][] = Array.from({ length: spec.cuts.length + 1 }, () => []);
    for (const pixel of component.pixels) {
      const value = spec.axis === "x" ? pixel % width : (pixel / width) | 0;
      let band = 0;
      while (band < spec.cuts.length && value >= spec.cuts[band]) band++;
      bands[band].push(pixel);
    }
    for (const pixels of bands) {
      if (pixels.length < minArea) continue;
      next.push({ ids: component.ids, ...boundsOf(pixels, width), pixels, area: pixels.length });
    }
  });
  return sortComponents(next);
}

/**
 * Replaces the colour of translucent rim pixels with the colour of their opaque
 * neighbours, spreading outward one ring per pass. Alpha is untouched — this
 * only removes the background tint baked into partially covered pixels.
 */
function extendEdgeColour(rgba: Buffer, width: number, height: number, passes: number): void {
  const solid = new Uint8Array(width * height);
  for (let i = 0; i < width * height; i++) solid[i] = rgba[i * 4 + 3] >= 250 ? 1 : 0;

  for (let pass = 0; pass < passes; pass++) {
    const updates: Array<[number, number, number, number]> = [];
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const i = y * width + x;
        if (solid[i] || rgba[i * 4 + 3] === 0) continue;
        let r = 0;
        let g = 0;
        let b = 0;
        let n = 0;
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            const xx = x + dx;
            const yy = y + dy;
            if (xx < 0 || yy < 0 || xx >= width || yy >= height) continue;
            const j = yy * width + xx;
            if (!solid[j]) continue;
            r += rgba[j * 4];
            g += rgba[j * 4 + 1];
            b += rgba[j * 4 + 2];
            n++;
          }
        }
        if (!n) continue;
        updates.push([i, r / n, g / n, b / n]);
      }
    }
    if (!updates.length) break;
    for (const [i, r, g, b] of updates) {
      rgba[i * 4] = Math.round(r);
      rgba[i * 4 + 1] = Math.round(g);
      rgba[i * 4 + 2] = Math.round(b);
    }
    for (const [i] of updates) solid[i] = 1;
  }
}

type Cutout = {
  index: number;
  buffer: Buffer;
  width: number;
  height: number;
  /** Where the crop sits on the source sheet, for the survey table. */
  left: number;
  top: number;
};

async function sliceSheet(sheet: SheetConfig, config: Config): Promise<Cutout[]> {
  const alphaLow = config.alphaLow ?? 14;
  const alphaHigh = config.alphaHigh ?? 243;
  const minArea = config.minArea ?? 1500;

  const source = sharp(path.join(ROOT, sheet.source)).ensureAlpha();
  const { width, height } = await source.metadata();
  if (!width || !height) throw new Error(`cannot read dimensions of ${sheet.source}`);
  const raw = await source.raw().toBuffer();

  const binary = new Uint8Array(width * height);
  for (let i = 0; i < width * height; i++) {
    binary[i] = raw[i * 4 + 3] > GROUP_THRESHOLD ? 1 : 0;
  }
  const closed = morph(
    morph(binary, width, height, CLOSE_RADIUS, "dilate"),
    width,
    height,
    CLOSE_RADIUS,
    "erode",
  );

  const { labels, components } = labelRegions(closed, width, height);
  let elements = sortComponents(components.filter((c) => c.area >= minArea));
  elements = applyMerges(elements, sheet.merge ?? [], width);
  elements = applySplits(elements, sheet.split ?? [], width, minArea);

  const cutouts: Cutout[] = [];
  for (let k = 0; k < elements.length; k++) {
    const element = elements[k];
    const ids = new Set(element.ids);
    const left = Math.max(0, element.x0 - PAD);
    const top = Math.max(0, element.y0 - PAD);
    const right = Math.min(width - 1, element.x1 + PAD);
    const bottom = Math.min(height - 1, element.y1 + PAD);
    const w = right - left + 1;
    const h = bottom - top + 1;

    const core = new Uint8Array(w * h);
    for (const i of element.pixels) {
      const x = i % width;
      const y = (i / width) | 0;
      core[(y - top) * w + (x - left)] = 1;
    }

    // Grow so the anti-aliased rim survives, but never over a neighbour's core.
    const region = morph(core, w, h, REGION_DILATE, "dilate");
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const si = (top + y) * width + (left + x);
        const di = y * w + x;
        const label = labels[si];
        if (label >= 0 && !ids.has(label) && !core[di]) region[di] = 0;
      }
    }

    const out = Buffer.alloc(w * h * 4);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const si = (top + y) * width + (left + x);
        const di = y * w + x;
        out[di * 4] = raw[si * 4];
        out[di * 4 + 1] = raw[si * 4 + 1];
        out[di * 4 + 2] = raw[si * 4 + 2];
        const a = region[di] ? raw[si * 4 + 3] : 0;
        // Gentle levels: trims the loose halo, keeps the gradient intact.
        out[di * 4 + 3] =
          a <= alphaLow
            ? 0
            : a >= alphaHigh
              ? 255
              : Math.round(((a - alphaLow) / (alphaHigh - alphaLow)) * 255);
      }
    }
    extendEdgeColour(out, w, h, DEFRINGE_PASSES);

    const buffer = await sharp(out, { raw: { width: w, height: h, channels: 4 } })
      .png({ compressionLevel: 9, adaptiveFiltering: true, palette: false })
      .toBuffer();

    cutouts.push({ index: k + 1, buffer, width: w, height: h, left, top });
  }
  return cutouts;
}

/** Numbered grid of every cutout, for eyeballing merges, splits and names. */
async function buildContactSheet(
  cutouts: Cutout[],
  labelFor: (cutout: Cutout) => string,
  destination: string,
): Promise<void> {
  const CELL = 160;
  const COLUMNS = 8;
  const CAPTION = 24;
  const rows = Math.ceil(cutouts.length / COLUMNS);
  const width = COLUMNS * CELL;
  const height = rows * (CELL + CAPTION);

  const layers: OverlayOptions[] = [];
  const captions: string[] = [];

  for (let i = 0; i < cutouts.length; i++) {
    const thumb = await sharp(cutouts[i].buffer)
      .resize(CELL - 12, CELL - 12, { fit: "inside" })
      .flatten({ background: "#f4f1ea" })
      .toBuffer();
    const meta = await sharp(thumb).metadata();
    const cx = (i % COLUMNS) * CELL;
    const cy = Math.floor(i / COLUMNS) * (CELL + CAPTION);
    layers.push({
      input: thumb,
      left: cx + Math.round((CELL - (meta.width ?? 0)) / 2),
      top: cy + Math.round((CELL - 12 - (meta.height ?? 0)) / 2),
    });
    const text = labelFor(cutouts[i]).replace(/[<>&]/g, "");
    captions.push(
      `<text x="${cx + CELL / 2}" y="${cy + CELL + 12}" font-size="11" font-family="monospace" fill="#222" text-anchor="middle">${text}</text>`,
    );
  }
  layers.push({
    input: Buffer.from(`<svg width="${width}" height="${height}">${captions.join("")}</svg>`),
    left: 0,
    top: 0,
  });

  await sharp({ create: { width, height, channels: 3, background: "#f4f1ea" } })
    .composite(layers)
    .png()
    .toFile(destination);
}

async function survey(sheet: SheetConfig, config: Config): Promise<void> {
  const cutouts = await sliceSheet(sheet, config);
  const dir = path.join(SURVEY_DIR, sheet.tag);
  await fs.rm(dir, { recursive: true, force: true });
  await fs.mkdir(dir, { recursive: true });

  for (const cutout of cutouts) {
    const named = sheet.names?.[String(cutout.index)]?.name;
    const stem = String(cutout.index).padStart(2, "0");
    await fs.writeFile(path.join(dir, `${stem}${named ? `-${named}` : ""}.png`), cutout.buffer);
  }
  const contactSheet = path.join(dir, "_contact-sheet.png");
  await buildContactSheet(
    cutouts,
    (cutout) => {
      const named = sheet.names?.[String(cutout.index)]?.name;
      return named ? `${cutout.index} ${named}` : String(cutout.index);
    },
    contactSheet,
  );

  console.log(`\n${sheet.tag}: ${cutouts.length} elements from ${sheet.source}`);
  for (const cutout of cutouts) {
    const named = sheet.names?.[String(cutout.index)]?.name ?? "(unnamed)";
    console.log(
      `  ${String(cutout.index).padStart(3)}  ${String(cutout.width).padStart(4)}x${String(cutout.height).padEnd(4)} @ ${cutout.left},${cutout.top}  ${named}`,
    );
  }
  console.log(`\n  contact sheet: ${path.relative(ROOT, contactSheet)}`);
}

async function write(sheets: SheetConfig[], config: Config): Promise<void> {
  const outDir = path.join(ROOT, config.outDir);
  await fs.mkdir(outDir, { recursive: true });

  // Clear generated files only — README.md and anything hand-added survive.
  for (const file of await fs.readdir(outDir)) {
    if (file.endsWith(".png") || file === "manifest.json") {
      await fs.rm(path.join(outDir, file));
    }
  }

  const manifest: ManifestEntry[] = [];
  const seen = new Set<string>();

  for (const sheet of sheets) {
    const cutouts = await sliceSheet(sheet, config);
    const missing = cutouts.filter((c) => !sheet.names?.[String(c.index)]).map((c) => c.index);
    if (missing.length) {
      throw new Error(
        `${sheet.tag}: no name for element${missing.length > 1 ? "s" : ""} ${missing.join(", ")}. ` +
          `Run --survey ${sheet.tag}, look at the contact sheet, then fill names in element-sheets.json.`,
      );
    }
    for (const cutout of cutouts) {
      const entry = sheet.names?.[String(cutout.index)] as NameEntry;
      const file = `${entry.name}.png`;
      if (seen.has(file)) throw new Error(`two elements both want to be called ${file}`);
      seen.add(file);
      await fs.writeFile(path.join(outDir, file), cutout.buffer);
      manifest.push({
        file: `/${config.outDir.replace(/^public\//, "")}/${file}`,
        name: entry.name,
        description: entry.description,
        tags: entry.tags,
        width: cutout.width,
        height: cutout.height,
        bytes: cutout.buffer.length,
        source: sheet.source.replace(/^public\//, ""),
      });
    }
    console.log(`${sheet.tag}: wrote ${cutouts.length} files from ${sheet.source}`);
  }

  manifest.sort((a, b) => a.name.localeCompare(b.name));
  await fs.writeFile(
    path.join(outDir, "manifest.json"),
    `${JSON.stringify(manifest, null, 2)}\n`,
  );

  const megabytes = manifest.reduce((total, entry) => total + entry.bytes, 0) / 1024 / 1024;
  console.log(
    `\n${manifest.length} files, ${megabytes.toFixed(2)} MB in ${config.outDir}, manifest.json rewritten.`,
  );
}

async function main(): Promise<void> {
  const argv = process.argv.slice(2);
  const config = JSON.parse(await fs.readFile(CONFIG_PATH, "utf8")) as Config;

  const tagFlag = argv[argv.indexOf("--sheet") + 1];
  const wanted = argv.includes("--sheet") ? tagFlag : undefined;

  const surveyIndex = argv.indexOf("--survey");
  if (surveyIndex >= 0) {
    const tag = wanted ?? argv[surveyIndex + 1];
    const sheets = tag ? config.sheets.filter((s) => s.tag === tag) : config.sheets;
    if (!sheets.length) throw new Error(`no sheet tagged "${tag}" in element-sheets.json`);
    for (const sheet of sheets) await survey(sheet, config);
    return;
  }

  if (argv.includes("--write")) {
    const sheets = wanted ? config.sheets.filter((s) => s.tag === wanted) : config.sheets;
    if (!sheets.length) throw new Error(`no sheet tagged "${wanted}" in element-sheets.json`);
    await write(sheets, config);
    return;
  }

  console.log(
    [
      "Slices an element sheet into named transparent PNGs.",
      "",
      "  npx tsx scripts/slice-element-sheet.ts --survey [tag]   inspect: numbered crops + contact sheet",
      "  npx tsx scripts/slice-element-sheet.ts --write [--sheet tag]   regenerate the output directory",
      "",
      `Sheets in element-sheets.json: ${config.sheets.map((s) => s.tag).join(", ")}`,
    ].join("\n"),
  );
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
