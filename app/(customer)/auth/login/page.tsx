export const dynamic = "force-dynamic";

import Image from "next/image";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { safeNext } from "@/lib/constants";
import { AuthForm } from "@/components/customer/auth-form";

export const metadata = { title: "Sign in" };

/**
 * A plain split screen, the shape people already know: a photograph on the
 * left (hidden on phones), the form on the right. Sign in and sign up are the
 * same form; a link under it switches between them.
 */
export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; error?: string }>;
}) {
  const { next, error } = await searchParams;
  // Already signed in (e.g. the back button after logging in): go on through.
  if (await auth()) redirect(safeNext(next));

  return (
    <div className="pn-container py-8 md:py-12">
      <div className="grid overflow-hidden rounded-card bg-pn-neutral-0 ring-1 ring-foreground/8 md:grid-cols-2">
        <div className="relative hidden min-h-[560px] md:block">
          <Image
            src="/demo/scenes/nursery.jpg"
            alt=""
            fill
            priority
            sizes="50vw"
            className="object-cover"
          />
          <div className="absolute inset-0 bg-linear-to-t from-pn-charcoal/70 via-pn-charcoal/10 to-transparent" />
          <div className="absolute inset-x-0 bottom-0 p-10 text-pn-neutral-0">
            <p className="pn-eyebrow text-pn-neutral-0/80">Peace Nursery</p>
            <p className="mt-3 max-w-sm text-2xl leading-snug">
              Healthy plants, grown in Hazaribagh and delivered to your door.
            </p>
          </div>
        </div>

        <div className="flex items-center justify-center px-6 py-10 sm:px-12">
          <div className="w-full max-w-sm">
            <AuthForm
              next={safeNext(next)}
              initialError={
                error ? "That sign-in link didn't work. Try again below." : undefined
              }
            />
          </div>
        </div>
      </div>
    </div>
  );
}
