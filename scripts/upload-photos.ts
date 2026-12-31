/**
 * Puts the starting catalogue's photos on the CDN (the public R2 bucket) and
 * attaches them to their products. Run once per environment, after the seed:
 *
 *   bun --preload ./scripts/harness/preload.ts scripts/upload-photos.ts
 *
 * Only a product with no photo at all is touched, so anything uploaded in
 * /admin is left alone and running it again adds nothing. Uses the app's own
 * signed-upload path (lib/storage.ts), like scripts/upload-home-plants.ts.
 */
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { prisma } from "@/lib/prisma";
import { generateStorageKey, getPublicUrl, getUploadUrl } from "@/lib/storage";

const products = await prisma.product.findMany({ where: { media: { none: {} } }, select: { id: true, slug: true, name: true } });

for (const p of products) {
  const files = ["", "-2", "-3", "-4"].map((n) => `${p.slug}${n}.jpg`).filter((f) => existsSync(`public/demo/products/${f}`));
  const media = [];
  for (const [sortOrder, file] of files.entries()) {
    const body = await readFile(`public/demo/products/${file}`);
    const key = generateStorageKey("products", file);
    const res = await fetch(await getUploadUrl(key, "image/jpeg", body.length), {
      method: "PUT",
      headers: { "content-type": "image/jpeg", "content-length": String(body.length) },
      body,
    });
    if (!res.ok) throw new Error(`Upload of ${file} failed: HTTP ${res.status} ${await res.text()}`);
    const url = getPublicUrl(key);
    if (!(await fetch(url)).ok) throw new Error(`${url} was uploaded but does not open`);
    media.push({ productId: p.id, url, storageKey: key, alt: p.name, sortOrder, isPrimary: sortOrder === 0 });
  }
  await prisma.productMedia.createMany({ data: media });
  console.log(`${p.slug}: ${media.length} photos`);
}
await prisma.$disconnect();
