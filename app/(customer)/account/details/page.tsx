export const dynamic = "force-dynamic";

import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/actions/users";
import { ProfileForm } from "@/components/customer/profile-form";
import { SignInMethods } from "@/components/customer/sign-in-methods";
import { SignOutButton } from "@/components/customer/sign-out-button";

export const metadata = { title: "My details" };

export default async function DetailsPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/auth/login");

  return (
    <div className="space-y-8">
      <h1>My details</h1>
      <section>
        <h2 className="text-lg font-semibold">About you</h2>
        <div className="mt-3">
          <ProfileForm name={user.name} phone={user.phone} />
        </div>
      </section>
      <section>
        <h2 className="text-lg font-semibold">How you sign in</h2>
        <div className="mt-3">
          <SignInMethods email={user.email} phone={user.loginPhone} />
        </div>
      </section>
      <SignOutButton />
    </div>
  );
}
