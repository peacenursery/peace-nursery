export const dynamic = "force-dynamic";

import { redirect } from "next/navigation";
import Link from "next/link";
import { Droplets, Plus } from "lucide-react";
import { getCurrentUser } from "@/lib/actions/users";
import { getMyPlants } from "@/lib/actions/plants";
import { getMyPointsSummary } from "@/lib/actions/loyalty";
import { signOut } from "@/lib/auth";
import { Avatar, AvatarImage, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { AddressManager } from "@/components/customer/address-manager";
import { NotificationSettings } from "@/components/customer/notification-settings";
import { PushOptIn } from "@/components/customer/push-optin";
import { ProfileForm } from "@/components/customer/profile-form";
import { LeafMark } from "@/components/shared/leaf-mark";
import { hasPushSubscription } from "@/lib/actions/push";

export const metadata = { title: "My Account" };

const dayFormatter = new Intl.DateTimeFormat("en-IN", {
  day: "numeric",
  month: "short",
});

/** "today", "tomorrow", "in 4 days", "3 days ago" — relative to whole days. */
function whenDue(date: Date, now: Date) {
  const days = Math.round(
    (new Date(date).setHours(0, 0, 0, 0) - new Date(now).setHours(0, 0, 0, 0)) /
      86_400_000
  );
  if (days < -1) return `${Math.abs(days)} days ago`;
  if (days === -1) return "yesterday";
  if (days === 0) return "today";
  if (days === 1) return "tomorrow";
  if (days <= 7) return `in ${days} days`;
  return `on ${dayFormatter.format(date)}`;
}

export default async function AccountPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/auth/login");

  const [pushSubscribed, plants, points] = await Promise.all([
    hasPushSubscription(),
    getMyPlants(),
    getMyPointsSummary(),
  ]);

  const now = new Date();

  // `nextWaterAt` is denormalised and indexed for exactly this read, so the
  // upcoming-care strip is a sort, not a computation.
  const upcoming = plants
    .filter((p) => !p.isArchived && p.nextWaterAt !== null)
    .sort((a, b) => a.nextWaterAt!.getTime() - b.nextWaterAt!.getTime())
    .slice(0, 4);

  return (
    <div className="max-w-3xl">
      <p className="pn-eyebrow text-pn-green-700">Your account</p>
      <h1 className="mt-3">
        {user.name ? `Hello, ${user.name.split(" ")[0]}` : "Hello"}
      </h1>

      <section className="mt-8 flex flex-wrap items-center gap-4 rounded-2xl bg-pn-ivory p-5 ring-1 ring-foreground/8">
        <Avatar size="lg">
          {user.image && <AvatarImage src={user.image} alt="" aria-hidden />}
          <AvatarFallback>
            {user.name?.charAt(0)?.toUpperCase() ?? "U"}
          </AvatarFallback>
        </Avatar>
        <div className="min-w-0 flex-1">
          <p className="font-medium">{user.name ?? "Your account"}</p>
          <p className="truncate text-sm text-muted-foreground">{user.email}</p>
        </div>
        <form
          action={async () => {
            "use server";
            await signOut({ redirectTo: "/" });
          }}
        >
          <Button type="submit" variant="outline" size="lg">
            Sign out
          </Button>
        </form>
      </section>

      {/* `updateUserProfile` existed with no caller, so this page could show a
          phone number nobody had any way to enter. */}
      <section className="mt-8">
        <h2 className="text-xl">Your details</h2>
        <div className="mt-4">
          <ProfileForm
            name={user.name}
            phone={user.phone}
            email={user.email}
          />
        </div>
      </section>

      {points && points.balance > 0 && (
        <p className="mt-4 text-sm text-muted-foreground">
          You have{" "}
          <Link href="/account/points" className="font-medium text-primary">
            {points.balance.toLocaleString("en-IN")} Peace Points
          </Link>
          {points.expiringSoon
            ? ` — ${points.expiringSoon.points.toLocaleString("en-IN")} of them lapse ${whenDue(points.expiringSoon.on, now)}.`
            : "."}
        </p>
      )}

      {/* Upcoming care. This is the reason to come back between orders, so it
          sits above settings rather than buried on the plants page. */}
      <section className="mt-10">
        <h2 className="text-xl">Coming up</h2>

        {upcoming.length > 0 ? (
          <ul className="mt-4 grid gap-2 sm:grid-cols-2">
            {upcoming.map((plant) => {
              const due = plant.nextWaterAt!;
              const overdue = due < now;
              const name =
                plant.nickname ?? plant.product?.name ?? "Your plant";

              return (
                <li key={plant.id}>
                  <Link
                    href="/account/plants"
                    className="flex items-center gap-3 rounded-2xl bg-pn-ivory p-4 ring-1 ring-foreground/8 transition-shadow hover:shadow-pn-sm"
                  >
                    <span className="pn-arch flex size-11 shrink-0 items-center justify-center bg-pn-sage-100 text-pn-green-700">
                      <Droplets className="size-4" aria-hidden />
                    </span>
                    <span className="min-w-0">
                      <span className="block truncate font-medium">{name}</span>
                      {/* Overdue is said in words, not signalled by colour. */}
                      <span className="block text-sm text-muted-foreground">
                        {overdue ? "Water was due " : "Water "}
                        {whenDue(due, now)}
                      </span>
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        ) : (
          <Link
            href="/account/plants"
            className="mt-4 flex flex-col items-center rounded-2xl border border-dashed border-border p-8 text-center transition-colors hover:border-pn-sage-400"
          >
            <LeafMark className="size-8 text-pn-sage-400" strokeWidth={1.25} />
            <span className="mt-3 font-medium">Add a plant</span>
            <span className="mt-1 max-w-xs text-sm text-muted-foreground">
              Tell us what you are growing and we will keep track of when it
              needs water.
            </span>
            <span className="mt-4 inline-flex items-center gap-1.5 text-sm font-medium text-primary">
              <Plus className="size-4" aria-hidden />
              Add one
            </span>
          </Link>
        )}
      </section>

      <section className="mt-12 border-t border-border pt-10">
        <AddressManager addresses={user.addresses} />
      </section>

      {/* The settings component existed but was rendered nowhere, so a
          customer had no way to change any of this. */}
      <section className="mt-12 space-y-4 border-t border-border pt-10">
        <h2 className="text-xl">Notifications</h2>
        <NotificationSettings />
        <PushOptIn initiallySubscribed={pushSubscribed} />
      </section>
    </div>
  );
}
