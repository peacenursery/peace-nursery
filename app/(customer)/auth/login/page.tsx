export const dynamic = "force-dynamic";

import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { safeNext } from "@/lib/constants";
import { AuthForm } from "@/components/customer/auth-form";
import { LeafMark } from "@/components/shared/leaf-mark";
import { NatureAccent } from "@/components/shared/nature-accent";
import { Reveal } from "@/components/customer/reveal";

export const metadata = { title: "Sign in" };

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; error?: string }>;
}) {
  const { next, error } = await searchParams;
  // Already signed in (e.g. the back button after logging in): go on through.
  if (await auth()) redirect(safeNext(next));

  return (
    <Reveal className="pn-container flex min-h-[70vh] max-w-md flex-col justify-center py-16">
      <div className="relative isolate">
        {/* The signature, at its smallest: a sun rising behind an arch. */}
        <span aria-hidden className="pn-sun -top-6 right-8 size-24" />
        <NatureAccent
          name="pothos-leaf-heart"
          width={70}
          className="-top-4 -left-6 -z-10 opacity-70"
        />
        <NatureAccent
          name="foliage-sprig-branching"
          width={110}
          className="-bottom-6 -right-6 -z-10 opacity-45"
        />

        <div className="pn-arch relative bg-pn-ivory px-8 pt-14 pb-8 ring-1 ring-foreground/8">
          <div className="flex flex-col items-center text-center">
            <LeafMark className="size-9 text-pn-green-700" strokeWidth={1.4} />
            <p className="pn-eyebrow mt-5 text-pn-green-700">Peace Nursery</p>
            <h1 className="mt-3 text-3xl">Good to see you</h1>
            <p className="mt-3 text-sm text-muted-foreground">
              Sign in to follow your orders, save addresses, and keep track of
              what you are growing.
            </p>
          </div>

          <div className="mt-8">
            <AuthForm
              next={safeNext(next)}
              initialError={
                error ? "That sign-in link didn't work. Try again below." : undefined
              }
            />
          </div>
        </div>
      </div>
    </Reveal>
  );
}
