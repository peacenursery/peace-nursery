import { redirect } from "next/navigation";

/** Gift cards now sit with coupons. */
export default function GiftCardsPage() {
  redirect("/admin/coupons#gift-cards");
}
