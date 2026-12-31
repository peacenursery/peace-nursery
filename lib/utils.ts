import { clsx, type ClassValue } from "clsx"
import { twMerge } from "tailwind-merge"
import { UserError } from "@/lib/user-error"

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

/** A calendar date the one way every screen shows it: "18 Nov 2026", in India time. */
export function formatDate(d: Date | string) {
  return new Date(d).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Kolkata",
  })
}

/**
 * The message an action may hand back to the browser: a UserError's
 * text is written for people; anything else (Prisma, a library, the network)
 * can carry table names or internals, so it becomes a generic line.
 */
export function publicError(error: unknown): string {
  return error instanceof UserError ? error.message : "Something went wrong. Please try again.";
}
