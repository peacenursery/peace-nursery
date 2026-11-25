/**
 * Files in R2 (lib/storage.ts, /api/upload) and realtime over Postgres
 * LISTEN/NOTIFY (lib/realtime.ts, /api/realtime).
 *
 * Storage runs against whatever S3 endpoint .env names: the `s3` compose
 * service (S3_ENDPOINT) locally and in CI. Only then does this file create
 * the two buckets and make the catalogue one public; it never changes a real
 * R2 bucket. Checks: catalogue files are public; customer files need a live
 * signature; an upload must be exactly the signed type and size.
 *
 * Realtime: a signed-in stream receives a nudge for its own user only.
 */

import { test, expect, describe, beforeAll, afterAll } from "bun:test";
import { AwsClient } from "aws4fetch";
import { pnPostJson, pnFetch, fileIp } from "../harness/net";
import { makeActor, destroyActor, type Actor } from "../harness/session";
import { deleteObject, getObjectUrl } from "@/lib/storage";
import { nudge } from "@/lib/realtime";

const IP = fileIp(import.meta.url);
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]);
const PUBLIC_BUCKET = process.env.R2_PUBLIC_BUCKET ?? "peacenursery";
const PRIVATE_BUCKET = process.env.R2_PRIVATE_BUCKET ?? "peacenursery-private";

let customer: Actor;
let other: Actor;
let admin: Actor;
const keys: string[] = [];

/** Local/CI only: both buckets exist and the catalogue one is world-readable, like R2's public bucket. */
async function prepareLocalBuckets() {
  const endpoint = process.env.S3_ENDPOINT;
  if (!endpoint) return;
  const s3 = new AwsClient({
    accessKeyId: process.env.R2_ACCESS_KEY_ID!,
    secretAccessKey: process.env.R2_SECRET_ACCESS_KEY!,
    service: "s3",
    region: process.env.S3_REGION ?? "us-east-1",
  });
  for (const bucket of [PUBLIC_BUCKET, PRIVATE_BUCKET]) {
    const res = await s3.fetch(`${endpoint}/${bucket}`, { method: "PUT" });
    if (!res.ok && res.status !== 409) throw new Error(`create bucket ${bucket}: HTTP ${res.status} ${await res.text()}`);
  }
  const policy = {
    Version: "2012-10-17",
    Statement: [{ Effect: "Allow", Principal: { AWS: ["*"] }, Action: ["s3:GetObject"], Resource: [`arn:aws:s3:::${PUBLIC_BUCKET}/*`] }],
  };
  const res = await s3.fetch(`${endpoint}/${PUBLIC_BUCKET}?policy`, { method: "PUT", body: JSON.stringify(policy) });
  if (!res.ok) throw new Error(`bucket policy: HTTP ${res.status} ${await res.text()}`);
}

beforeAll(async () => {
  await prepareLocalBuckets();
  [customer, other, admin] = await Promise.all([
    makeActor("storcust"),
    makeActor("storother"),
    makeActor("storadmin", "SUPER_ADMIN"),
  ]);
});

afterAll(async () => {
  for (const k of keys) await deleteObject(k).catch(() => {});
  for (const a of [customer, other, admin]) if (a) await destroyActor(a);
});

async function presign(actor: Actor, folder: string, filename = "leaf.png", contentType = "image/png", size = PNG.length) {
  const res = await pnPostJson("/api/upload", { filename, contentType, folder, size }, { cookie: actor.cookie, ip: IP });
  const body = (await res.json()) as { uploadUrl: string; key: string; publicUrl: string | null; error?: string };
  if (res.ok) keys.push(body.key);
  return { status: res.status, ...body };
}

/** Straight to the storage server, like the browser does. */
const put = (url: string, body: BodyInit, type = "image/png") =>
  fetch(url, { method: "PUT", body, headers: { "content-type": type } });

describe("uploads to R2", () => {
  test("a catalogue file is public at R2_PUBLIC_URL", async () => {
    const p = await presign(admin, "products");
    expect(p.status).toBe(200);
    expect(p.publicUrl).toBe(`${process.env.R2_PUBLIC_URL}/${p.key}`);
    const up = await put(p.uploadUrl, PNG);
    expect(up.status, await up.text()).toBe(200);

    const res = await fetch(p.publicUrl!);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("image/png");
    expect(new Uint8Array(await res.arrayBuffer())).toEqual(PNG);
  });

  test("a customer file is private and opens only with a live signature", async () => {
    const p = await presign(customer, "reviews");
    expect(p.publicUrl).toBeNull();
    expect((await put(p.uploadUrl, PNG)).status).toBe(200);

    const signed = await getObjectUrl(p.key, 60);
    // Refused without the signature (R2 says 400, S3 servers 403).
    expect((await fetch(signed.split("?")[0])).status).toBeGreaterThanOrEqual(400);
    const ok = await fetch(signed);
    expect(ok.status).toBe(200);
    expect(new Uint8Array(await ok.arrayBuffer())).toEqual(PNG);
    expect((await fetch(signed.replace(/X-Amz-Signature=[0-9a-f]+/, `X-Amz-Signature=${"0".repeat(64)}`))).status).toBeGreaterThanOrEqual(400);
  });

  test("the key's extension follows the declared type, not the file name", async () => {
    const p = await presign(customer, "reviews", "evil.html", "image/png");
    expect(p.key).toMatch(/\.png$/);
  });

  test("an upload of another type or another size than was signed is refused", async () => {
    const p = await presign(customer, "support");
    expect((await put(p.uploadUrl, "<script>alert(1)</script>", "text/html")).status).toBeGreaterThanOrEqual(400);
    expect((await put(p.uploadUrl, new Uint8Array([...PNG, 0]))).status).toBeGreaterThanOrEqual(400);
    expect((await put(p.uploadUrl.replace(/X-Amz-Signature=[0-9a-f]+/, `X-Amz-Signature=${"0".repeat(64)}`), PNG)).status).toBeGreaterThanOrEqual(400);
  });

  test("a declared size over the cap, or no size, gets no upload URL", async () => {
    expect((await presign(customer, "support", "big.png", "image/png", 10 * 1024 * 1024 + 1)).status).toBe(400);
    const none = await pnPostJson("/api/upload", { filename: "a.png", contentType: "image/png", folder: "support" }, { cookie: customer.cookie, ip: IP });
    expect(none.status).toBe(400);
    expect((await presign(customer, "support", "page.html", "text/html")).status).toBe(400);
  });

  test("customers can't upload to catalogue folders; strangers can't upload at all", async () => {
    expect((await presign(customer, "products")).status).toBe(403);
    const anon = await pnPostJson("/api/upload", { filename: "a.png", contentType: "image/png", folder: "reviews", size: 12 }, { ip: IP });
    expect(anon.status).toBe(401);
  });
});

describe("/api/realtime", () => {
  /** Reads a stream incrementally; `until` waits for text or gives up after `ms`. */
  function streamOf(res: Response) {
    const reader = res.body!.getReader();
    const decoder = new TextDecoder();
    let text = "";
    let pending: ReturnType<typeof reader.read> | null = null;
    return {
      async until(want: string, ms: number) {
        const deadline = Date.now() + ms;
        while (!text.includes(want) && Date.now() < deadline) {
          const next = (pending ??= reader.read());
          const timeout = new Promise<"timeout">((r) => setTimeout(() => r("timeout"), Math.max(0, deadline - Date.now())));
          const chunk = await Promise.race([next, timeout]);
          if (chunk === "timeout") break;
          pending = null;
          if (chunk.done) break;
          text += decoder.decode(chunk.value);
        }
        return text;
      },
      close: () => reader.cancel().catch(() => {}),
    };
  }

  test("signed out gets 401", async () => {
    expect((await pnFetch("/api/realtime", { ip: IP })).status).toBe(401);
  });

  test("a nudge reaches its own user's stream, and not another user's", async () => {
    const mineRes = await pnFetch("/api/realtime", { cookie: customer.cookie, ip: IP });
    expect(mineRes.headers.get("content-type")).toContain("text/event-stream");
    const mine = streamOf(mineRes);
    const theirs = streamOf(await pnFetch("/api/realtime", { cookie: other.cookie, ip: IP }));
    try {
      expect(await mine.until(": connected", 10_000)).toContain(": connected");
      expect(await theirs.until(": connected", 10_000)).toContain(": connected");

      await nudge(customer.userId, "support");
      await nudge(customer.userId, "notification");
      const got = await mine.until("event: notification", 10_000);
      expect(got).toContain("event: support");
      expect(got).toContain("event: notification");

      expect(await theirs.until("event:", 1_500)).not.toContain("event:");
    } finally {
      await mine.close();
      await theirs.close();
    }
  }, 40_000);
});
