import Image from "next/image";
import Link from "next/link";
import { cn } from "@/lib/utils";

/**
 * The dove wordmark (2400×1266, transparent) is trimmed to its artwork, so it
 * renders whole with `object-contain` at header height. Its greens need a
 * light ground: there is no white-ink version, so on dark grounds it goes on a
 * cream plaque (Guide §28).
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
        src="/assets/logo.png"
        alt="Peace Nursery"
        width={2400}
        height={1266}
        priority={priority}
        sizes="240px"
        className={cn(
          "h-10 w-auto object-contain md:h-14",
          imageClassName
        )}
      />
    </Link>
  );
}

/**
 * The dove alone, for tight spots (bottom nav, avatars, favicon-scale UI).
 * A separate 629×900 asset, so it needs no cropping.
 */
export function LogoMark({ className }: { className?: string }) {
  return (
    <Image
      src="/assets/logo-mark.png"
      alt=""
      width={629}
      height={900}
      aria-hidden
      className={cn("size-6 object-contain", className)}
    />
  );
}
