export const dynamic = "force-dynamic";

import { redirect } from "next/navigation";
import Link from "next/link";
import { getCurrentUser } from "@/lib/actions/users";
import { getMyPointsSummary } from "@/lib/actions/loyalty";
import { signOut } from "@/lib/auth";
import { Avatar, AvatarImage, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { ProfileForm } from "@/components/customer/profile-form";
import { Reveal } from "@/components/customer/reveal";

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

/**
 * The profile page: who you are and how to reach you, and nothing else.
 *
 * Addresses and notifications used to be stacked below this, then briefly
 * tabs on top of it. They are their own sidebar destinations now — the
 * sidebar is the navigation, and a second row of tabs underneath it was two
 * navigations for one set of pages.
 *
 * The upcoming-care strip that used to sit here has moved to /account/plants,
 * where the same list already existed under "Upcoming care".
 */
export default async function AccountPage() {
  // Neither depends on the other; the redirect for a signed-out visitor is
  // decided after both are back.
  const [user, points] = await Promise.all([
    getCurrentUser(),
    getMyPointsSummary(),
  ]);
  if (!user) redirect("/auth/login");
  const now = new Date();

  return (
    <Reveal className="max-w-3xl">
      <h1 className="pn-rise">
        {user.name ? `Hello, ${user.name.split(" ")[0]}` : "Hello"}
      </h1>

      <section className="pn-card pn-lift mt-8 flex flex-wrap items-center gap-4 p-5">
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

      {/* `updateUserProfile` existed with no caller, so this page could show a
          phone number nobody had any way to enter. */}
      <section className="mt-8">
        <h2 className="text-lg font-semibold">Your details</h2>
        <div className="mt-4">
          <ProfileForm name={user.name} phone={user.phone} email={user.email} />
        </div>
      </section>
    </Reveal>
  );
}
