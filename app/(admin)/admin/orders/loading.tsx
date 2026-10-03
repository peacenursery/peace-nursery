import { AdminListSkeleton } from "@/components/admin/admin-skeletons"

export default function OrdersLoading() {
  return <AdminListSkeleton withStats rows={8} />
}
