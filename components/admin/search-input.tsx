"use client"

import { useEffect, useRef, useState } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import { Search } from "lucide-react"
import { Input } from "@/components/ui/input"
import { cn } from "@/lib/utils"

/**
 * Search that writes to the URL, so a filtered list stays shareable and the
 * back button works.
 *
 * Debounced at 300ms. It previously called `router.replace` on every
 * keystroke, which meant a server round trip and a full list re-query per
 * character typed.
 */
export function SearchInput({
  placeholder = "Search…",
  label,
  className,
}: {
  placeholder?: string
  /** Accessible name. Falls back to the placeholder. */
  label?: string
  className?: string
}) {
  const router = useRouter()
  const searchParams = useSearchParams()
  const [value, setValue] = useState(searchParams.get("search") ?? "")
  const timer = useRef<ReturnType<typeof setTimeout>>(null)
  const current = searchParams.get("search") ?? ""

  useEffect(() => {
    if (value === current) return

    if (timer.current) clearTimeout(timer.current)
    timer.current = setTimeout(() => {
      const params = new URLSearchParams(searchParams.toString())
      if (value) {
        params.set("search", value)
        params.set("page", "1")
      } else {
        params.delete("search")
        params.delete("page")
      }
      router.replace(`?${params.toString()}`)
    }, 300)

    return () => {
      if (timer.current) clearTimeout(timer.current)
    }
  }, [value, current, router, searchParams])

  return (
    <div className={cn("relative max-w-sm flex-1", className)}>
      <Search
        className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
        aria-hidden
      />
      <Input
        type="search"
        placeholder={placeholder}
        aria-label={label ?? placeholder}
        value={value}
        onChange={(e) => setValue(e.target.value)}
        // `md:pl-9` is not redundant: the base Input sets `md:px-2.5`, and
        // without a matching `md:` left-padding override the icon and the
        // placeholder text collide from the md breakpoint up (every admin
        // screen).
        className="pl-9 md:pl-9"
      />
    </div>
  )
}
