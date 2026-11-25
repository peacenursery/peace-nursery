/**
 * Our own sign-in (lib/session.ts, lib/sign-in-codes.ts, lib/actions/auth.ts):
 *
 * - codes: right code once, a new code replaces the old, wrong tries per code
 *   and per address per day, the resend gap, per-IP quotas
 * - code sign-in over HTTP sets a session cookie that opens /account
 * - sign-up: never changes an existing account; applies only in the browser
 *   that asked for it
 * - password sign-in, wrong password, expired and deleted sessions; a
 *   password change signs out every other browser
 * - the Firebase SMS fallback refuses forged tokens; phone sign-in is India-only
 *
 * Codes are captured from the dry-run log line: this process runs with no
 * WhatsApp or Resend credentials, so nothing reaches a real person.
 */

import { test, expect, describe, beforeAll, afterAll, spyOn } from "bun:test";
import { SignJWT, generateKeyPair } from "jose";
import { pnFetch, fileIp } from "../harness/net";
import { callAction } from "../harness/action";
import { renderCheck } from "../harness/render";
import { prisma } from "@/lib/prisma";
import { testEmail } from "../harness/env";
import { hashPassword } from "@/lib/password";
import { issueSession, hashToken } from "@/lib/session";
import { SESSION_COOKIE } from "@/lib/session-cookie";
import { sendWhatsAppOtp, sendWhatsAppTemplate, verifyFirebasePhoneToken } from "@/lib/phone-otp";
import { createHash } from "node:crypto";
import { checkSignInCode, sendSignInCode, CodeError } from "@/lib/sign-in-codes";

const IP = fileIp(import.meta.url);
const AUTH = "lib/actions/auth.ts";

for (const k of ["WHATSAPP_TOKEN", "WHATSAPP_PHONE_NUMBER_ID", "WHATSAPP_OTP_TEMPLATE", "RESEND_API_KEY", "DEV_OTP_CODE", "WHATSAPP_ONLY_TO"]) delete process.env[k];

/** Sends a code in-process (from `ip`) and returns it from the dry-run log line. */
async function codeFor(target: { email: string } | { phone: string }, payload?: object, ip = "test-ip-a"): Promise<string> {
  const spy = spyOn(console, "info").mockImplementation(() => {});
  try {
    await sendSignInCode(target, ip, payload);
    const line = String(spy.mock.calls.at(-1)?.[0] ?? "");
    const code = /: (\d{6})$/.exec(line)?.[1];
    if (!code) throw new Error(`no code in log line: ${line}`);
    return code;
  } finally {
    spy.mockRestore();
  }
}

/** Clears the resend gap so the next code can go at once. */
const backdateCodes = () => prisma.signInCode.updateMany({ data: { createdAt: new Date(Date.now() - 60_000) } });

const sessionCookieFrom = (res: Response) =>
  res.headers
    .getSetCookie()
    .find((c) => c.startsWith(`${SESSION_COOKIE}=`) && !c.startsWith(`${SESSION_COOKIE}=;`))
    ?.split(";")[0];

// One address per concern: the 5-codes-an-hour limit is real here too.
const emails = [
  testEmail("codes"),
  testEmail("httpcode"),
  testEmail("pw"),
  testEmail("expired"),
  testEmail("quota"),
  testEmail("taken"),
  testEmail("newsignup"),
  testEmail("othersignup"),
  testEmail("pwchange"),
];
const sha256 = (v: string) => createHash("sha256").update(v).digest("hex");
const PHONE = "+919000000101";

afterAll(async () => {
  await prisma.user.deleteMany({ where: { OR: [{ email: { in: emails } }, { loginPhone: PHONE }] } });
});

describe("sign-in codes", () => {
  const target = { email: emails[0] };

  test("the right code works once", async () => {
    const code = await codeFor(target);
    expect(await checkSignInCode(target, code)).toBeNull();
    await expect(checkSignInCode(target, code)).rejects.toThrow("no longer valid");
  });

  test("a second send within 30 s is refused", async () => {
    await expect(codeFor(target)).rejects.toThrow("just sent");
    await backdateCodes();
  });

  test("a new code replaces the old one", async () => {
    const first = await codeFor(target);
    await backdateCodes();
    const second = await codeFor(target);
    if (second !== first) await expect(checkSignInCode(target, first)).rejects.toThrow(CodeError);
    expect(await checkSignInCode(target, second)).toBeNull();
    await backdateCodes();
  });

  test("wrong tries are counted and the third kills the code", async () => {
    const code = await codeFor(target);
    const wrong = code === "000000" ? "111111" : "000000";
    await expect(checkSignInCode(target, wrong)).rejects.toThrow("2 tries left");
    await expect(checkSignInCode(target, wrong)).rejects.toThrow("1 try left");
    await expect(checkSignInCode(target, wrong)).rejects.toThrow("Too many wrong tries");
    await expect(checkSignInCode(target, code)).rejects.toThrow(CodeError);
    await backdateCodes();
  });

  test("the tenth wrong try of the day stops code sign-in for the address", async () => {
    const t = { email: testEmail("wrongday") };
    for (let batch = 0; batch < 4; batch++) {
      const code = await codeFor(t, undefined, `wrongday-ip-${batch}`);
      const wrong = code === "000000" ? "111111" : "000000";
      for (let i = 0; i < 3; i++) await checkSignInCode(t, wrong).catch(() => {});
      await backdateCodes();
    }
    // 12 wrong tries recorded (3 per code): even the right code is refused now.
    const code = await codeFor(t, undefined, "wrongday-ip-last");
    await expect(checkSignInCode(t, code)).rejects.toThrow("today");
    await prisma.signInCode.deleteMany({ where: { createdAt: { gt: new Date(Date.now() - 3_600_000) }, attempts: { gt: 0 } } });
  });

  test("the payload comes back with its code", async () => {
    const other = { email: emails[3] };
    const code = await codeFor(other, { name: "Sign Up", passwordHash: "x:y", browser: "b" });
    expect(await checkSignInCode(other, code)).toEqual({ name: "Sign Up", passwordHash: "x:y", browser: "b" });
    await backdateCodes();
  });

  test("an expired code is refused", async () => {
    const expired = { email: emails[3] };
    const code = await codeFor(expired);
    await prisma.signInCode.updateMany({ where: { consumedAt: null }, data: { expiresAt: new Date(Date.now() - 1000) } });
    await expect(checkSignInCode(expired, code)).rejects.toThrow("expired");
    await backdateCodes();
  });

  test("a stranger using up one IP's quota for an address doesn't block its owner", async () => {
    const victim = { email: emails[4] };
    for (let i = 0; i < 5; i++) {
      await codeFor(victim, undefined, "stranger-ip");
      await backdateCodes();
    }
    await expect(codeFor(victim, undefined, "stranger-ip")).rejects.toThrow("Too many codes");
    const own = await codeFor(victim, undefined, "owner-ip");
    expect(await checkSignInCode(victim, own)).toBeNull();
    await backdateCodes();
  });

  test("only hashes are stored", async () => {
    const row = await prisma.signInCode.findFirstOrThrow({ orderBy: { createdAt: "desc" } });
    expect(row.targetHash).not.toContain("@");
    expect(row.codeHash).toMatch(/^[0-9a-f]{64}$/);
  });
});

describe("development and testing switches", () => {
  const withEnv = async (vars: Record<string, string | undefined>, fn: () => Promise<void>) => {
    const before = Object.fromEntries(Object.keys(vars).map((k) => [k, process.env[k]]));
    Object.assign(process.env, vars);
    for (const [k, v] of Object.entries(vars)) if (v === undefined) delete process.env[k];
    try {
      await fn();
    } finally {
      for (const [k, v] of Object.entries(before)) {
        if (v === undefined) delete process.env[k];
        else process.env[k] = v;
      }
    }
  };

  test("DEV_OTP_CODE makes every code that one, and sends nothing", async () => {
    await withEnv({ DEV_OTP_CODE: "123456" }, async () => {
      const t = { email: testEmail("devcode") };
      expect(await codeFor(t)).toBe("123456");
      expect(await checkSignInCode(t, "123456")).toBeNull();
    });
    await backdateCodes();
  });

  test("DEV_OTP_CODE is ignored in production", async () => {
    await withEnv({ DEV_OTP_CODE: "123456", NODE_ENV: "production", RESEND_API_KEY: undefined }, async () => {
      // A real code goes out; with no mail provider in production that fails, as it must.
      await expect(sendSignInCode({ email: testEmail("prodcode") }, "test-ip-prod")).rejects.toThrow("not set up");
    });
  });

  test("WHATSAPP_ONLY_TO skips every other number without calling Meta", async () => {
    const calls = spyOn(globalThis, "fetch");
    try {
      await withEnv({ WHATSAPP_ONLY_TO: "919999999999" }, async () => {
        const log = spyOn(console, "info").mockImplementation(() => {});
        try {
          await sendWhatsAppOtp("919000000101", "424242");
          await sendWhatsAppTemplate("919000000101", "order_dispatched", ["PN-1", "Ravi"]);
          expect(log.mock.calls.some((c) => String(c[0]).includes("only-to] skipped"))).toBe(true);
        } finally {
          log.mockRestore();
        }
      });
      expect(calls.mock.calls.filter((c) => String(c[0]).includes("graph.facebook.com")).length).toBe(0);
    } finally {
      calls.mockRestore();
    }
  });
});

describe("sign-up", () => {
  test("a sign-up for an address that already has an account changes nothing on it", async () => {
    const email = emails[5];
    const original = await hashPassword("Owners-password-1");
    await prisma.user.create({ data: { email, name: "Owner", emailVerified: new Date(), passwordHash: original } });
    // What a stranger's sign-up leaves behind, even confirmed from their own browser.
    const code = await codeFor({ email }, { name: "Mallory", passwordHash: await hashPassword("Mallory-1234"), browser: sha256("mallory") });
    const r = await callAction(AUTH, "verifyCode", [email, code, "/"], { ip: IP, cookie: "pn_signup=mallory" });
    expect(sessionCookieFrom(r.res)).toBeTruthy();
    const after = await prisma.user.findFirstOrThrow({ where: { email } });
    expect(after.passwordHash).toBe(original);
    expect(after.name).toBe("Owner");
  });

  test("a new account gets its name and password in the browser that signed up", async () => {
    const email = emails[6];
    const code = await codeFor({ email }, { name: "New Person", passwordHash: await hashPassword("New-person-1"), browser: sha256("this-browser") });
    const r = await callAction(AUTH, "verifyCode", [email, code, "/"], { ip: IP, cookie: "pn_signup=this-browser" });
    expect(sessionCookieFrom(r.res)).toBeTruthy();
    const user = await prisma.user.findFirstOrThrow({ where: { email } });
    expect(user.name).toBe("New Person");
    const login = await callAction(AUTH, "signInWithPassword", [email, "New-person-1", "/"], { ip: IP });
    expect(sessionCookieFrom(login.res)).toBeTruthy();
  });

  test("confirmed in another browser, a sign-up's password isn't applied", async () => {
    const email = emails[7];
    const code = await codeFor({ email }, { name: "Planted", passwordHash: await hashPassword("Planted-123"), browser: sha256("attacker") });
    const r = await callAction(AUTH, "verifyCode", [email, code, "/"], { ip: IP });
    expect(sessionCookieFrom(r.res)).toBeTruthy();
    const user = await prisma.user.findFirstOrThrow({ where: { email } });
    expect(user.passwordHash).toBeNull();
    expect(user.name).toBeNull();
  });
});

describe("code sign-in over HTTP", () => {
  test("a confirmed code creates the account and its session opens /account", async () => {
    const email = emails[1];
    const code = await codeFor({ email });
    const r = await callAction(AUTH, "verifyCode", [email, code, "/account"], { ip: IP });
    const cookie = sessionCookieFrom(r.res);
    expect(cookie, r.raw.slice(0, 300)).toBeTruthy();

    const user = await prisma.user.findFirstOrThrow({ where: { email } });
    expect(user.emailVerified).not.toBeNull();
    const page = await renderCheck("/account", { cookie, ip: IP });
    expect(page.kind).toBe("ok");
  }, 60_000);

  test("a phone code signs in by loginPhone and pre-fills the contact number", async () => {
    const code = await codeFor({ phone: PHONE });
    const r = await callAction(AUTH, "verifyCode", ["9000000101", code, "/"], { ip: IP });
    expect(sessionCookieFrom(r.res)).toBeTruthy();
    const user = await prisma.user.findUniqueOrThrow({ where: { loginPhone: PHONE } });
    expect(user.phone).toBe("9000000101");
  });

  test("a wrong code sets no cookie", async () => {
    const r = await callAction(AUTH, "verifyCode", [emails[1], "123456", "/"], { ip: IP });
    expect(sessionCookieFrom(r.res)).toBeUndefined();
    expect((r.value as { ok: boolean }).ok).toBe(false);
  });
});

describe("password and sessions", () => {
  const email = emails[2];
  let userId = "";

  beforeAll(async () => {
    userId = (
      await prisma.user.create({ data: { email, emailVerified: new Date(), passwordHash: await hashPassword("Correct-horse-1") } })
    ).id;
  });

  test("the right password signs in; a wrong one doesn't", async () => {
    const bad = await callAction(AUTH, "signInWithPassword", [email, "nope-nope-1", "/"], { ip: IP });
    expect(bad.value).toEqual({ ok: false, error: expect.stringContaining("don't match") });
    expect(sessionCookieFrom(bad.res)).toBeUndefined();

    const good = await callAction(AUTH, "signInWithPassword", [email.toUpperCase(), "Correct-horse-1", "/"], { ip: IP });
    expect(sessionCookieFrom(good.res)).toBeTruthy();
  });

  test("only the token's hash is stored", async () => {
    const { token } = await issueSession(userId);
    const row = await prisma.session.findUniqueOrThrow({ where: { tokenHash: hashToken(token) } });
    expect(row.tokenHash).not.toBe(token);
  });

  test("an expired or deleted session is signed out", async () => {
    const { token } = await issueSession(userId);
    const cookie = `${SESSION_COOKIE}=${token}`;
    expect((await renderCheck("/account", { cookie, ip: IP })).kind).toBe("ok");

    await prisma.session.update({ where: { tokenHash: hashToken(token) }, data: { expiresAt: new Date(Date.now() - 1000) } });
    expect((await renderCheck("/account", { cookie, ip: IP })).kind).toBe("redirect");

    const other = await issueSession(userId);
    await prisma.session.deleteMany({ where: { tokenHash: hashToken(other.token) } });
    expect((await renderCheck("/account", { cookie: `${SESSION_COOKIE}=${other.token}`, ip: IP })).kind).toBe("redirect");
  }, 60_000);

  test("changing the password signs out every other browser", async () => {
    const other = await prisma.user.create({ data: { email: emails[8], emailVerified: new Date() } });
    const here = await issueSession(other.id);
    const elsewhere = await issueSession(other.id);
    const r = await callAction(AUTH, "updatePassword", ["Brand-new-pass-1"], { ip: IP, cookie: `${SESSION_COOKIE}=${here.token}` });
    const fresh = sessionCookieFrom(r.res);
    expect(fresh, r.raw.slice(0, 300)).toBeTruthy();
    expect(await prisma.session.count({ where: { tokenHash: { in: [hashToken(here.token), hashToken(elsewhere.token)] } } })).toBe(0);
    expect((await renderCheck("/account", { cookie: fresh, ip: IP })).kind).toBe("ok");
    expect((await renderCheck("/account", { cookie: `${SESSION_COOKIE}=${elsewhere.token}`, ip: IP })).kind).toBe("redirect");
  }, 60_000);

  test("no cookie at all is bounced by the proxy to the login page", async () => {
    const res = await pnFetch("/account/orders", { ip: IP });
    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toContain("/auth/login?next=%2Faccount%2Forders");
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
      const forged = await new SignJWT({ phone_number: PHONE, auth_time: now, firebase: { sign_in_provider: "phone" } })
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

  test("the sign-in action refuses a bad token and sets no cookie", async () => {
    const r = await callAction(AUTH, "signInWithFirebasePhone", ["forged.token.here", "/"], { ip: IP });
    expect(r.value).toEqual({ ok: false, error: expect.stringContaining("couldn't confirm") });
    expect(sessionCookieFrom(r.res)).toBeUndefined();
  });
});

describe("phone sign-in is India-only", () => {
  for (const number of ["+14155550100", "+447700900123", "12345", "+91 5876543210"]) {
    test(`sendCode refuses ${number}`, async () => {
      const r = await callAction(AUTH, "sendCode", [number], { ip: IP });
      expect(r.value).toEqual({ ok: false, error: expect.stringContaining("Indian mobile") });
    });
  }
});
