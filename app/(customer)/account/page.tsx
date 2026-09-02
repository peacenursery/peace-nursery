export const dynamic = "force-dynamic";

import { redirect } from "next/navigation";
import Link from "next/link";
import { getCurrentUser } from "@/lib/actions/users";
import { signOut } from "@/lib/auth";
import { Avatar, AvatarImage, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { AddressManager } from "@/components/customer/address-manager";
import { Package, Heart, Bell } from "lucide-react";

export const metadata = { title: "My Account" };

export default async function AccountPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/auth/login");

  return (
    <section className="py-8">
      <div className="pn-container max-w-2xl">
        <h1 className="font-display text-3xl font-semibold">My Account</h1>

        {/* Profile */}
        <Card className="mt-8">
          <CardContent className="flex items-center gap-4">
            <Avatar size="lg">
              {user.image && (
                <AvatarImage src={user.image} alt={user.name ?? ""} />
              )}
              <AvatarFallback>
                {user.name?.charAt(0)?.toUpperCase() ?? "U"}
              </AvatarFallback>
            </Avatar>
            <div className="flex-1">
              <p className="font-medium">{user.name}</p>
              <p className="text-sm text-muted-foreground">{user.email}</p>
              {user.phone && (
                <p className="text-sm text-muted-foreground">{user.phone}</p>
              )}
            </div>
            <form
              action={async () => {
                "use server";
                await signOut({ redirectTo: "/" });
              }}
            >
              <Button type="submit" variant="outline" size="sm">
                Sign out
              </Button>
            </form>
          </CardContent>
        </Card>

        {/* Quick links */}
        <div className="mt-6 flex flex-wrap gap-2">
          <Button variant="outline" asChild>
            <Link href="/account/orders">
              <Package data-icon="inline-start" />
              My Orders
            </Link>
          </Button>
          <Button variant="outline" asChild>
            <Link href="/account/wishlist">
              <Heart data-icon="inline-start" />
              Wishlist
            </Link>
          </Button>
        </div>

        <Separator className="my-8" />

        {/* Addresses */}
        <AddressManager addresses={user.addresses} />
      </div>
    </section>
  );
}
