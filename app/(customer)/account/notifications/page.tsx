export const dynamic = "force-dynamic";

import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { NotificationSettings } from "@/components/customer/notification-settings";
import { PushOptIn } from "@/components/customer/push-optin";
import { hasPushSubscription } from "@/lib/actions/push";

export const metadata = { title: "Notifications" };

export default async function NotificationsPage() {
  const session = await auth();
  if (!session?.user) redirect("/auth/login");

  const pushSubscribed = await hasPushSubscription();

  return (
    <div className="max-w-3xl">
      <p className="pn-eyebrow text-pn-green-700">Settings</p>
      <h1 className="pn-editorial mt-3 text-3xl leading-tight md:text-4xl">
        Notifications
      </h1>
      <p className="mt-2 text-sm text-muted-foreground">
        What we tell you about, and where it reaches you.
      </p>

      {/* Neither component gets a wrapper heading — each titles itself, and
          the profile page used to print "Notifications" directly above
          "Notification Preferences". */}
      <div className="mt-8 space-y-4">
        <NotificationSettings />
        <PushOptIn initiallySubscribed={pushSubscribed} />
      </div>
    </div>
  );
}
