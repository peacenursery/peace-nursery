import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";

export async function GET(request: NextRequest) {
  const q = request.nextUrl.searchParams.get("q")?.trim();

  if (!q || q.length < 2) {
    return NextResponse.json([]);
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
