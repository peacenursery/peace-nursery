import Image from "next/image";
import { cn } from "@/lib/utils";

/** Real photographed cut-outs from public/assets/nature, varied by position. */
const PLANTS = [
  { src: "/assets/nature/monstera-cluster.png", ratio: "aspect-[336/305]" },
  { src: "/assets/nature/pothos-potted.png", ratio: "aspect-[228/294]" },
  { src: "/assets/nature/peace-lily-potted.png", ratio: "aspect-[224/339]" },
  { src: "/assets/nature/bonsai-tree-potted.png", ratio: "aspect-[259/277]" },
  { src: "/assets/nature/snake-plant-potted.png", ratio: "aspect-[169/317]" },
] as const;

/**
 * What a tile shows until it has its own photo: a real plant standing on a
 * sage ground, never a "photo coming soon" box a customer has to read past.
 * Decorative — the tile's own label names it.
 */
export function PlantFallback({ index = 0, className }: { index?: number; className?: string }) {
  const plant = PLANTS[index % PLANTS.length];
  return (
    <span aria-hidden className={cn("absolute inset-0 overflow-hidden bg-pn-sage-100", className)}>
      <span className="absolute top-[12%] left-1/2 aspect-square w-[78%] -translate-x-1/2 rounded-full bg-pn-sage-200/80" />
      <span className={cn("absolute bottom-[30%] left-1/2 w-[46%] max-w-[13rem] -translate-x-1/2", plant.ratio)}>
        <Image src={plant.src} alt="" fill sizes="220px" className="object-contain object-bottom transition-transform duration-700 ease-out group-hover:scale-[1.04] motion-reduce:transition-none" />
      </span>
    </span>
  );
}
