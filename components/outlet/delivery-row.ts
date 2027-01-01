/** What the outlet's order pages load for each delivery (OUTLET_DELIVERY_INCLUDE). */
export const OUTLET_DELIVERY_INCLUDE = {
  items: { where: { cancelledAt: null }, select: { id: true, name: true, quantity: true, total: true, variant: { select: { product: { select: { media: { where: { isPrimary: true }, take: 1, select: { url: true } } } } } } } },
  order: {
    select: {
      orderNumber: true,
      createdAt: true,
      notes: true,
      user: { select: { name: true } },
      address: {
        select: { name: true, phone: true, addressLine1: true, addressLine2: true, city: true, pincode: true },
      },
    },
  },
} as const;

export type OutletDeliveryRow = {
  id: string;
  status: string;
  mode: string;
  etaDaysMin: number;
  etaDaysMax: number;
  createdAt: Date;
  offerExpiresAt: Date | null;
  riderId: string | null;
  trackingNumber: string | null;
  courierName: string | null;
  attempts: number;
  failReason: string | null;
  proofNote: string | null;
  items: Array<{ id: string; name: string; quantity: number; total: unknown; variant: { product: { media: Array<{ url: string }> } } }>;
  order: {
    orderNumber: string;
    notes: string | null;
    user: { name: string | null };
    address: {
      name: string;
      phone: string;
      addressLine1: string;
      addressLine2: string | null;
      city: string;
      pincode: string;
    } | null;
  };
};
