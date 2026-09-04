import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { rateLimit, clientKey } from "@/lib/rate-limit";

/** Typeahead fires per keystroke, so this is set well above human typing. */
const SEARCH_LIMIT = 60;
const SEARCH_WINDOW_MS = 60_000;

export async function GET(request: NextRequest) {
  const q = request.nextUrl.searchParams.get("q")?.trim();

  if (!q || q.length < 2) {
    return NextResponse.json([]);
  }

  // Anonymous and unauthenticated by design, and every call is a database
  // query plus a SearchQuery insert — so it is worth capping per caller.
  if (!rateLimit(`search:${await clientKey()}`, SEARCH_LIMIT, SEARCH_WINDOW_MS)) {
    return NextResponse.json(
      { error: "Too many searches — please slow down" },
      { status: 429 }
    );
  }

  const products = await prisma.product.findMany({
    where: {
      status: "PUBLISHED",
      OR: [
        { name: { contains: q, mode: "insensitive" } },
        { shortDescription: { contains: q, mode: "insensitive" } },
      ],
    },
    select: {
      id: true,
      name: true,
      slug: true,
      variants: {
        select: { price: true },
        orderBy: { price: "asc" },
        take: 1,
      },
      media: {
        where: { isPrimary: true },
        select: { url: true },
        take: 1,
      },
    },
    take: 8,
    orderBy: { name: "asc" },
  });

  const session = await auth();
  prisma.searchQuery
    .create({
      data: {
        query: q,
        resultsCount: products.length,
        userId: session?.user?.id ?? null,
      },
    })
    .catch(() => {});

  const results = products.map((p) => ({
    id: p.id,
    name: p.name,
    slug: p.slug,
    price: p.variants[0] ? Number(p.variants[0].price) : null,
    image: p.media[0]?.url ?? null,
  }));

  return NextResponse.json(results);
}
