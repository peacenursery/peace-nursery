/**
 * Checks the R2 settings in .env against the real buckets: a signed upload
 * of the wrong type or size is refused, the exact one lands, the public file
 * is readable at R2_PUBLIC_URL, a private file only with a signature. Writes
 * two 12-byte files and deletes them.
 *
 *   bun --preload ./scripts/harness/preload.ts scripts/r2-check.ts
 *
 * (On the server: docker compose -f infra/docker-compose.yml --env-file infra/.env
 *  run --rm migrate bun --preload ./scripts/harness/preload.ts scripts/r2-check.ts)
 */
import { deleteObject, getObjectUrl, getPublicUrl, getUploadUrl } from "@/lib/storage";

if (process.env.S3_ENDPOINT) console.warn(`Note: S3_ENDPOINT is set (${process.env.S3_ENDPOINT}), so this checks that, not R2.`);

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]);
const put = (url: string, body: BodyInit, type: string) => fetch(url, { method: "PUT", body, headers: { "content-type": type } });
let failed = 0;
const check = (label: string, ok: boolean, detail = "") => {
  console.log(`${ok ? "ok  " : "FAIL"} ${label}${detail ? `  (${detail})` : ""}`);
  if (!ok) failed++;
};

for (const [folder, isPublic] of [["products", true], ["reviews", false]] as const) {
  const key = `${folder}/${Date.now()}-r2-check.png`;
  const url = await getUploadUrl(key, "image/png", PNG.length);
  check(`${folder}: upload as text/html refused`, (await put(url, "<b>x</b>", "text/html")).status === 403);
  check(`${folder}: upload of another size refused`, (await put(url, new Uint8Array([...PNG, 0]), "image/png")).status === 403);
  const up = await put(url, PNG, "image/png");
  check(`${folder}: exact upload accepted`, up.ok, up.ok ? "" : `HTTP ${up.status} ${(await up.text()).slice(0, 160)}`);

  if (isPublic) {
    const res = await fetch(getPublicUrl(key));
    check(`${folder}: public at R2_PUBLIC_URL`, res.ok, `HTTP ${res.status}`);
  } else {
    const signed = await getObjectUrl(key, 60);
    check(`${folder}: private without a signature`, (await fetch(signed.split("?")[0])).status !== 200);
    check(`${folder}: readable with a signature`, (await fetch(signed)).ok);
  }
  await deleteObject(key);
}

console.log(failed ? `\n${failed} check(s) failed: see docs/DEPLOYMENT.md "R2".` : "\nR2 is set up correctly.");
process.exit(failed ? 1 : 0);
