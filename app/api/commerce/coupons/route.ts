import { NextResponse } from "next/server";
import { getEligibleCouponsForCart, applyCoupon } from "@/lib/actions/commerce";

export async function GET() {
  const result = await getEligibleCouponsForCart();

  if (!result) {
    return NextResponse.json(
      { error: "Cart is empty or user not authenticated" },
      { status: 400 }
    );
  }

  return NextResponse.json(result);
}

export async function POST(request: Request) {
  // An absent or malformed body makes request.json() fail, and an uncaught
  // failure in a route handler is a 500 with an empty body — which is what
  // `POST /api/commerce/coupons` returned for a request with no body at all.
  //
  // try/catch rather than `.catch()`: with no body and no content-type,
  // request.json() throws SYNCHRONOUSLY, so there is no promise for `.catch`
  // to attach to and the rejection escapes. A malformed body rejects
  // asynchronously. Only try/catch covers both.
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    body = {};
  }

  const { code } = (body ?? {}) as { code?: unknown };

  // Checked for being a usable string, not merely truthy: a number or an object
  // passed the old `!code` test and went on to applyCoupon.
  if (typeof code !== "string" || code.trim().length === 0) {
    return NextResponse.json({ error: "Coupon code required" }, { status: 400 });
  }
  if (code.length > 64) {
    return NextResponse.json({ error: "That coupon code is not valid" }, { status: 400 });
  }

  const result = await applyCoupon(code);

  if (!result) {
    return NextResponse.json(
      { error: "Cart is empty or user not authenticated" },
      { status: 400 }
    );
  }

  return NextResponse.json(result);
}
