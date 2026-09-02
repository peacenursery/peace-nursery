import Image from "next/image";
import Link from "next/link";
import { cn } from "@/lib/utils";

export function Logo({ className }: { className?: string }) {
  return (
    <Link href="/" className={cn("flex items-center gap-2", className)}>
      <Image
        src="/assets/full_logo_transparent.png"
        alt="Peace Nursery"
        width={140}
        height={40}
        className="h-8 w-auto"
        priority
      />
    </Link>
  );
}
