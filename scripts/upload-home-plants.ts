/**
 * Puts the home hero's plant cut-outs on the CDN (the public R2 bucket) and
 * points the home page content at them. Run once per environment:
 *
 *   bun --preload ./scripts/harness/preload.ts scripts/upload-home-plants.ts
 *
 * Uses the app's own signed-upload path (lib/storage.ts), so R2 enforces the
 * type and size exactly as it does for an admin upload. Only slots still on a
 * local /assets/ path (or empty) are replaced, so a plant an admin already
 * chose in Content → Home is left alone. Safe to run again.
 */
import { readFile, stat } from "node:fs/promises";
import { prisma } from "@/lib/prisma";
import { generateStorageKey, getPublicUrl, getUploadUrl } from "@/lib/storage";
import { HOME_DEFAULTS } from "@/lib/home-content";

const SLOTS = HOME_DEFAULTS.hero.plants;

async function upload(localPath: string): Promise<string> {
  const file = `public${localPath}`;
  const { size } = await stat(file);
  const key = generateStorageKey("banners", `home-${localPath.split("/").pop()}`);
  const res = await fetch(await getUploadUrl(key, "image/png", size), {
    method: "PUT",
    headers: { "content-type": "image/png", "content-length": String(size) },
    body: await readFile(file),
  });
  if (!res.ok) throw new Error(`Upload of ${localPath} failed: HTTP ${res.status} ${await res.text()}`);
  return getPublicUrl(key);
}

const block = await prisma.contentBlock.findFirst({ where: { type: "HOME_PAGE", page: "home-settings" } });
const content = (block?.content ?? {}) as { hero?: { plants?: Partial<typeof SLOTS> } & Record<string, unknown> };
const current = { ...SLOTS, ...(content.hero?.plants ?? {}) };

const plants = { ...current };
for (const slot of Object.keys(SLOTS) as (keyof typeof SLOTS)[]) {
  const value = current[slot];
  if (value && !value.startsWith("/assets/")) {
    console.log(`${slot}: kept ${value}`);
    continue;
  }
  plants[slot] = await upload(value || SLOTS[slot]);
  console.log(`${slot}: ${plants[slot]}`);
}

const next = { ...content, hero: { ...(content.hero ?? {}), plants } };
if (block) {
  await prisma.contentBlock.update({ where: { id: block.id }, data: { content: next } });
} else {
  await prisma.contentBlock.create({ data: { type: "HOME_PAGE", page: "home-settings", title: "Home page", content: next } });
}
console.log("Home page now uses the CDN plants. The page picks them up when its content cache refreshes (a few minutes), or on the next save in Content → Home.");
await prisma.$disconnect();
