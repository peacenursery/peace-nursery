/** WhatsApp delivery reports: only Meta's signed reports are believed, and a failure is recorded with its reason. */
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import crypto from "node:crypto";
import { prisma } from "@/lib/prisma";
import { pnFetch, pnPostJson } from "../harness/net";

const URL = "/api/whatsapp/webhook";
const secret = process.env.WHATSAPP_APP_SECRET;
const DETAIL = "pntest delivery report";
const report = (status: string) =>
  JSON.stringify({
    entry: [{ changes: [{ field: "messages", value: { statuses: [{ status, recipient_id: "919999991234", errors: [{ code: 131042, title: "Payment issue", error_data: { details: DETAIL } }] }] } }] }],
  });
const logged = () => prisma.messageLog.findMany({ where: { error: { contains: DETAIL } } });

const clean = async () => {
  await prisma.messageLog.deleteMany({ where: { error: { contains: DETAIL } } });
};
beforeAll(clean);
afterAll(clean);

describe("WhatsApp webhook", () => {
  test("answers Meta's URL check only with the right token", async () => {
    const ask = (token: string, challenge: string) =>
      pnFetch(`${URL}?hub.mode=subscribe&hub.verify_token=${token}&hub.challenge=${encodeURIComponent(challenge)}`);
    const ok = await ask("peace-nursery", "12345");
    expect(ok.status).toBe(200);
    expect(await ok.text()).toBe("12345");
    expect((await ask("wrong", "12345")).status).toBe(403);
    expect((await ask("peace-nursery", "<script>")).status).toBe(403);
  });

  test("refuses unsigned and wrongly signed reports", async () => {
    expect((await pnPostJson(URL, report("failed"))).status).toBe(400);
    expect((await pnPostJson(URL, report("failed"), { headers: { "x-hub-signature-256": `sha256=${"0".repeat(64)}` } })).status).toBe(400);
    expect(await logged()).toHaveLength(0);
  });

  test.skipIf(!secret)("records a failure with its reason, and nothing for a delivered message", async () => {
    for (const status of ["delivered", "failed"]) {
      const body = report(status);
      const signature = `sha256=${crypto.createHmac("sha256", secret!).update(body).digest("hex")}`;
      expect((await pnPostJson(URL, body, { headers: { "x-hub-signature-256": signature } })).status).toBe(200);
    }
    const rows = await logged();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ channel: "WHATSAPP", to: "…1234", status: "FAILED", error: `131042 Payment issue: ${DETAIL}` });
  });
});
