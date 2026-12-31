import Image from "next/image";
import { cn } from "@/lib/utils";

/** Real photographed cut-outs from public/assets/nature, varied by position. */
const PLANTS = [
  "/assets/nature/monstera-cluster.png",
  "/assets/nature/pothos-potted-v2.png",
  "/assets/nature/peace-lily-potted-v2.png",
  "/assets/nature/bonsai-tree-potted.png",
  "/assets/nature/snake-plant-potted.png",
] as const;

/**
 * What a tile shows until it has its own photo: a real plant standing on a
 * sage ground, never a "photo coming soon" box a customer has to read past.
 * Decorative — the tile's own label names it.
 *
 * `place` is the box the plant stands in. It is bounded on all four sides, so
 * the whole plant always fits, whatever shape the tile takes.
 */
export function PlantFallback({
  index = 0,
  className,
  place = "inset-x-[15%] top-[10%] bottom-[30%]",
}: {
  index?: number;
  className?: string;
  place?: string;
}) {
  return (
    <span aria-hidden className={cn("absolute inset-0 overflow-hidden bg-pn-sage-100", className)}>
      <span className={cn("absolute", place)}>
        <span className="absolute left-1/2 aspect-square h-full -translate-x-1/2 rounded-full bg-pn-sage-200/80" />
        <Image src={PLANTS[index % PLANTS.length]} alt="" fill sizes="(max-width: 768px) 60vw, 380px" className="object-contain object-bottom transition-transform duration-700 ease-out group-hover:scale-[1.04] motion-reduce:transition-none" />
      </span>
    </span>
  );
}
