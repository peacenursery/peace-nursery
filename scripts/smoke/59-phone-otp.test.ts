/**
 * Phone sign-in codes (lib/phone-otp.ts, app/api/auth/sms-hook,
 * lib/actions/auth.ts):
 *
 * - the Supabase Send SMS Hook only answers correctly signed calls, only for
 *   +91 numbers, and hands a code to an open intercept instead of sending it
 * - the SMS fallback refuses anything that isn't a valid Firebase phone token
 * - phone sign-in refuses non-Indian numbers before anything is sent
 *
 * Nothing here reaches a real person: the 91900000xxxx numbers are no one's,
 * so a code that goes to WhatsApp is either a dry-run (no Meta credentials,
 * 200) or refused by Meta (502). Refused numbers never reach Supabase. Needs
 * SEND_SMS_HOOK_SECRET in .env (the same value the dev server reads).
 */

/** Sent on to WhatsApp: dry-run without Meta credentials, or Meta refusing a fake number. */
const SENT_TO_WHATSAPP = [200, 502];

import { test, expect, describe, afterAll } from "bun:test";
import crypto from "node:crypto";
import { SignJWT, generateKeyPair } from "jose";
import { pnFetch, bodyOf, fileIp } from "../harness/net";
import { callAction } from "../harness/action";
import { prisma } from "@/lib/prisma";
import { verifyHookSignature, verifyFirebasePhoneToken } from "@/lib/phone-otp";

const IP = fileIp(import.meta.url);
const SECRET = process.env.SEND_SMS_HOOK_SECRET;
if (!SECRET) throw new Error("SEND_SMS_HOOK_SECRET is not set in .env — cannot run this tier");

// Numbers in a range no real subscriber has in this test DB; cleaned up below.
const PHONE = "919000000101";
const EXPIRED_PHONE = "919000000102";

function sign(body: string, secret = SECRET!, id: string = crypto.randomUUID(), ts = Math.floor(Date.now() / 1000)) {
  const key = Buffer.from(secret.replace(/^v1,whsec_/, ""), "base64");
  const sig = crypto.createHmac("sha256", key).update(`${id}.${ts}.${body}`).digest("base64");
  return { "webhook-id": id, "webhook-timestamp": String(ts), "webhook-signature": `v1,${sig}` };
}

async function hook(payload: unknown, headers?: Record<string, string>) {
  const body = JSON.stringify(payload);
  const res = await pnFetch("/api/auth/sms-hook", {
    method: "POST",
    ip: IP,
    headers: { "content-type": "application/json", ...(headers ?? sign(body)) },
    body,
  });
  return { status: res.status, body: await bodyOf(res) };
}

afterAll(async () => {
  await prisma.phoneOtpIntercept.deleteMany({ where: { phone: { in: [PHONE, EXPIRED_PHONE] } } });
});

describe("hook signature (Standard Webhooks)", () => {
  const body = '{"user":{"phone":"919000000101"},"sms":{"otp":"123456"}}';
  const h = sign(body);
  const headers = { id: h["webhook-id"], timestamp: h["webhook-timestamp"], signature: h["webhook-signature"] };

  test("accepts the right secret, one of several signatures, and nothing else", () => {
    expect(verifyHookSignature(body, headers, SECRET)).toBe(true);
    expect(verifyHookSignature(body, { ...headers, signature: `v1,AAAA ${headers.signature}` }, SECRET)).toBe(true);
    expect(verifyHookSignature(body + " ", headers, SECRET)).toBe(false);
    expect(verifyHookSignature(body, headers, "v1,whsec_" + Buffer.from("other").toString("base64"))).toBe(false);
    expect(verifyHookSignature(body, headers, undefined)).toBe(false);
    expect(verifyHookSignature(body, { ...headers, signature: null }, SECRET)).toBe(false);
  });

  test("refuses a stale timestamp (replay)", () => {
    const old = sign(body, SECRET, "id-1", Math.floor(Date.now() / 1000) - 600);
    expect(
      verifyHookSignature(body, { id: "id-1", timestamp: old["webhook-timestamp"], signature: old["webhook-signature"] }, SECRET)
    ).toBe(false);
  });
});

describe("POST /api/auth/sms-hook", () => {
  test("unsigned or wrongly signed calls get 401", async () => {
    const payload = { user: { phone: PHONE }, sms: { otp: "111111" } };
    expect((await hook(payload, { "webhook-id": "x", "webhook-timestamp": "1", "webhook-signature": "v1,AAAA" })).status).toBe(401);
    expect((await hook(payload, sign("different body"))).status).toBe(401);
  });

  test("non-Indian numbers are refused, even when signed", async () => {
    const r = await hook({ user: { phone: "14155550100" }, sms: { otp: "111111" } });
    expect(r.status).toBe(400);
  });

  test("an open intercept receives the code instead of WhatsApp", async () => {
    await prisma.phoneOtpIntercept.upsert({
      where: { phone: PHONE },
      create: { phone: PHONE, expiresAt: new Date(Date.now() + 30_000) },
      update: { otp: null, expiresAt: new Date(Date.now() + 30_000) },
    });
    const r = await hook({ user: { phone: PHONE }, sms: { otp: "424242" } });
    expect(r.status).toBe(200);
    expect((await prisma.phoneOtpIntercept.findUnique({ where: { phone: PHONE } }))?.otp).toBe("424242");

    // Already filled: a second code is not swapped in; it goes to WhatsApp.
    expect(SENT_TO_WHATSAPP).toContain((await hook({ user: { phone: PHONE }, sms: { otp: "999999" } })).status);
    expect((await prisma.phoneOtpIntercept.findUnique({ where: { phone: PHONE } }))?.otp).toBe("424242");
  });

  test("an expired intercept is ignored", async () => {
    await prisma.phoneOtpIntercept.upsert({
      where: { phone: EXPIRED_PHONE },
      create: { phone: EXPIRED_PHONE, expiresAt: new Date(Date.now() - 1000) },
      update: { otp: null, expiresAt: new Date(Date.now() - 1000) },
    });
    expect(SENT_TO_WHATSAPP).toContain((await hook({ user: { phone: EXPIRED_PHONE }, sms: { otp: "123123" } })).status);
    expect((await prisma.phoneOtpIntercept.findUnique({ where: { phone: EXPIRED_PHONE } }))?.otp).toBeNull();
  });
});

describe("Firebase token check (SMS fallback)", () => {
  test("rejects garbage and a token not signed by Google", async () => {
    const prev = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;
    process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID = "pn-test";
    try {
      expect(await verifyFirebasePhoneToken("not-a-jwt")).toBeNull();
      // Right shape, right claims, wrong signer: what a forger would send.
      const { privateKey } = await generateKeyPair("RS256");
      const now = Math.floor(Date.now() / 1000);
      const forged = await new SignJWT({ phone_number: "+919000000101", auth_time: now, firebase: { sign_in_provider: "phone" } })
        .setProtectedHeader({ alg: "RS256", kid: "forged" })
        .setIssuer("https://securetoken.google.com/pn-test")
        .setAudience("pn-test")
        .setSubject("someone")
        .setIssuedAt(now)
        .setExpirationTime(now + 3600)
        .sign(privateKey);
      expect(await verifyFirebasePhoneToken(forged)).toBeNull();
    } finally {
      process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID = prev;
    }
  });

  test("the sign-in action refuses a bad token without touching Supabase", async () => {
    const r = await callAction("lib/actions/auth.ts", "signInWithFirebasePhone", ["forged.token.here", "/"], { ip: IP });
    expect(r.value).toEqual({ ok: false, error: expect.stringContaining("couldn't confirm") });
  });
});

describe("phone sign-in is India-only", () => {
  for (const number of ["+14155550100", "+447700900123", "12345", "+91 5876543210"]) {
    test(`sendCode refuses ${number}`, async () => {
      const r = await callAction("lib/actions/auth.ts", "sendCode", [number], { ip: IP });
      expect(r.value).toEqual({ ok: false, error: expect.stringContaining("Indian mobile") });
    });
  }
});
