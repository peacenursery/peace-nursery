import Image from "next/image";
import Link from "next/link";
import { cn } from "@/lib/utils";

/**
 * The supplied logo is a 2288×2288 PNG whose artwork occupies roughly the
 * middle band — x 5.5–91.5%, y 21–62.5%. Rendered whole at header height the
 * wordmark came out around 13px tall inside a box of empty pixels, and it
 * shipped 1.5MB to do it.
 *
 * So the box is set to the artwork's own 2.07:1 aspect and the image is
 * cropped to it with object-fit. That is a uniform scale plus a crop of
 * transparent padding: no stretch, no recolour, no substitution (Guide §28).
 * `sizes` keeps the served variant small — the optimiser has no idea we only
 * display a slice.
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
        height={2288}
        priority={priority}
        sizes="240px"
        className={cn(
          "h-8 w-[4.14rem] object-cover object-[50%_38%] md:h-9 md:w-[4.66rem]",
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
