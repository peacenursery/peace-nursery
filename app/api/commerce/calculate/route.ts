import { NextResponse } from "next/server";
import { calculateCartTotal } from "@/lib/actions/commerce";

export async function POST(request: Request) {
  // try/catch rather than `.catch()`: a request with no body and no
  // content-type makes request.json() throw synchronously, so there is no
  // promise for `.catch` to attach to and the rejection escapes as a 500.
  // A malformed body rejects asynchronously. Only try/catch covers both.
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    body = {};
  }

  const raw = (body ?? {}) as { couponCode?: unknown };
  // Narrowed to a string: `couponCode` was cast, not checked, so a number or an
  // object reached calculateCartTotal with the wrong type.
  const couponCode = typeof raw.couponCode === "string" ? raw.couponCode : undefined;

  const result = await calculateCartTotal(couponCode);

  if (!result) {
    return NextResponse.json(
      { error: "Cart is empty or user not authenticated" },
      { status: 400 }
    );
  }

  return NextResponse.json(result);
}
