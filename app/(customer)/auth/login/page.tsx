import { signIn } from "@/lib/auth";
import { Button } from "@/components/ui/button";
import { LeafMark } from "@/components/shared/leaf-mark";
import { NatureAccent } from "@/components/shared/nature-accent";
import { Reveal } from "@/components/customer/reveal";

export const metadata = { title: "Sign in" };

export default function LoginPage() {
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

          <form
            className="mt-8"
            action={async () => {
              "use server";
              await signIn("google", { redirectTo: "/" });
            }}
          >
            <Button
              type="submit"
              variant="outline"
              className="w-full bg-pn-neutral-0"
              size="lg"
            >
              {/* Google's own mark, in Google's own colours — their brand
                  guidelines require it, so it is not a palette exception we
                  get to make. */}
              <svg className="size-5" viewBox="0 0 24 24" aria-hidden>
                <path
                  d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1z"
                  fill="#4285F4"
                />
                <path
                  d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                  fill="#34A853"
                />
                <path
                  d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                  fill="#FBBC05"
                />
                <path
                  d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                  fill="#EA4335"
                />
              </svg>
              Continue with Google
            </Button>
          </form>
        </div>
      </div>

      {/* Google is the only way in, by decision rather than omission — say so
          rather than leaving someone hunting for an email field. */}
      <p className="mt-6 text-center text-xs text-muted-foreground">
        Google is the only sign-in we offer. No passwords to forget.
      </p>
    </Reveal>
  );
}
