import Image from "next/image";
import Link from "next/link";
import { cn } from "@/lib/utils";

/**
 * The logo PNG (2288×1055) is already trimmed to its artwork, so it renders
 * whole with `object-contain` at header height.
 *
 * There is no transparent white-ink logo in `public/assets` — `full_logo_white`
 * and `textual_logo_white_logo` are the green mark on a *white background*, and
 * `05_logo_reverse` bakes in a rounded green card. Guide §28 only permits the
 * logo on Forest Pine "when using the approved white logo asset", so anywhere
 * the ground is dark the logo goes on a cream plaque instead.
 */
export function Logo({
  className,
  imageClassName,
  priority = false,
}: {
  className?: string;
  imageClassName?: string;
  priority?: boolean;
}) {
  return (
    <Link
      href="/"
      aria-label="Peace Nursery — home"
      className={cn(
        "inline-flex shrink-0 rounded-md focus-visible:outline-none",
        className
      )}
    >
      <Image
        src="/assets/full_logo_transparent.png"
        alt="Peace Nursery"
        width={2288}
        height={1055}
        priority={priority}
        sizes="240px"
        className={cn(
          "h-10 w-auto object-contain md:h-12",
          imageClassName
        )}
      />
    </Link>
  );
}

/**
 * Mark only, for tight spots (bottom nav, avatars, favicon-scale UI).
 * A separate 160×180 asset, so it needs no cropping.
 */
export function LogoMark({ className }: { className?: string }) {
  return (
    <Image
      src="/assets/01_logo_mark.png"
      alt=""
      width={160}
      height={180}
      aria-hidden
      className={cn("size-6 object-contain", className)}
    />
  );
}
