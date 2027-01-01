import Image from "next/image";
import { LeafMark } from "@/components/shared/leaf-mark";
import { cn } from "@/lib/utils";

/** A product's small square photo beside its name, or a leaf while it has none. Decorative: the name is next to it. */
export function ItemThumb({ src, className, sizes = "96px" }: { src?: string | null; className?: string; sizes?: string }) {
  return (
    <span aria-hidden className={cn("relative grid size-12 shrink-0 place-items-center overflow-hidden rounded-xl bg-pn-sage-100", className)}>
      {src ? <Image src={src} alt="" fill sizes={sizes} className="object-cover" /> : <LeafMark className="size-1/2 text-pn-green-700/45" strokeWidth={1.25} />}
    </span>
  );
}
