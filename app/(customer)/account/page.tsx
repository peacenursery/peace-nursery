export const dynamic = "force-dynamic";

import { redirect } from "next/navigation";
import Link from "next/link";
import { getCurrentUser } from "@/lib/actions/users";
import { getMyPointsSummary } from "@/lib/actions/loyalty";
import { signOut } from "@/lib/auth";
import { LogOut } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ProfileForm } from "@/components/customer/profile-form";
import { SignInMethods } from "@/components/customer/sign-in-methods";
import { Reveal } from "@/components/customer/reveal";
import { istDayStart } from "@/lib/datetime";

export const metadata = { title: "My Account" };

const dayFormatter = new Intl.DateTimeFormat("en-IN", {
  day: "numeric",
  month: "short",
  timeZone: "Asia/Kolkata",
});

/** "today", "tomorrow", "in 4 days", "3 days ago" — whole days in India, whatever the server's zone. */
function whenDue(date: Date, now: Date) {
  const days = Math.round((istDayStart(date).getTime() - istDayStart(now).getTime()) / 86_400_000);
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
    <Reveal>
      {/* Name and email are not repeated in a card here: the sidebar shows
          them, and so does the form below. Sign out sits on the title's row,
          the one action on this page that is not part of the form. */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <h1 className="pn-rise break-words">
            {user.name ? `Hello, ${user.name.split(" ")[0]}` : "Hello"}
          </h1>
        </div>
        <form
          action={async () => {
            "use server";
            await signOut({ redirectTo: "/" });
          }}
        >
          <Button type="submit" variant="outline" size="lg">
            <LogOut data-icon="inline-start" />
            Sign out
          </Button>
        </form>
      </div>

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
          <ProfileForm name={user.name} phone={user.phone} />
        </div>
      </section>

      <section className="mt-10">
        <h2 className="text-lg font-semibold">How you sign in</h2>
        <div className="mt-4">
          <SignInMethods email={user.email} phone={user.loginPhone} />
        </div>
      </section>
    </Reveal>
  );
}
