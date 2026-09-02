import type { Prisma } from "@/generated/prisma/client";

export type ProductWithDetails = Prisma.ProductGetPayload<{
  include: {
    variants: true;
    media: true;
    categories: { include: { category: true } };
    productType: true;
  };
}>;

export type ProductWithVariants = Prisma.ProductGetPayload<{
  include: {
    variants: true;
    media: { where: { isPrimary: true }; take: 1 };
  };
}>;

export type CategoryWithChildren = Prisma.CategoryGetPayload<{
  include: { children: true };
}>;

export type CartWithItems = Prisma.CartGetPayload<{
  include: {
    items: {
      include: {
        variant: {
          include: {
            product: {
              include: {
                media: { where: { isPrimary: true }; take: 1 };
              };
            };
          };
        };
      };
    };
  };
}>;

export type OrderWithDetails = Prisma.OrderGetPayload<{
  include: {
    items: { include: { variant: true } };
    user: true;
    address: true;
    payments: true;
  };
}>;

export interface DashboardStats {
  totalRevenue: number;
  totalOrders: number;
  totalCustomers: number;
  lowStockCount: number;
}

export interface PaginationParams {
  page?: number;
  limit?: number;
  search?: string;
  sort?: string;
  order?: "asc" | "desc";
}

export interface PaginatedResult<T> {
  data: T[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}
