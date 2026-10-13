export const dynamic = "force-dynamic";

import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { Reveal } from "@/components/customer/reveal";
import { NewPasswordForm } from "@/components/customer/new-password-form";

export const metadata = { title: "Set a new password" };

/**
 * The end of "forgot password": the visitor has just signed in with a code,
 * so they are authenticated and only need to choose a password.
 */
export default async function ResetPasswordPage() {
  if (!(await auth())) redirect("/auth/login");

  return (
    <Reveal className="pn-container flex min-h-[60vh] max-w-md flex-col justify-center py-16">
      <div className="pn-arch bg-pn-ivory px-8 pt-14 pb-8 ring-1 ring-foreground/8">
        <h1 className="text-center text-3xl">Set a new password</h1>
        <p className="mt-3 text-center text-sm text-muted-foreground">
          You&apos;re signed in. Choose a password for next time.
        </p>
        <div className="mt-8">
          <NewPasswordForm />
        </div>
      </div>
    </Reveal>
  );
}
