"use client"

import { useEffect, useRef, useState } from "react"
import { cn } from "@/lib/utils"

/**
 * Storefront markup drawn at a desktop width and scaled down to fit the box,
 * so an admin sees the real layout rather than a squashed one. Inert: nothing
 * in it can be clicked or focused.
 */
export function ScaledPreview({
  width = 1200,
  className,
  children,
}: {
  width?: number
  className?: string
  children: React.ReactNode
}) {
  const outer = useRef<HTMLDivElement>(null)
  const inner = useRef<HTMLDivElement>(null)
  const [fit, setFit] = useState({ scale: 1, height: 0 })

  useEffect(() => {
    const o = outer.current
    const i = inner.current
    if (!o || !i) return
    const observer = new ResizeObserver(() => {
      const scale = Math.min(1, o.clientWidth / width)
      setFit({ scale, height: i.offsetHeight * scale })
    })
    observer.observe(o)
    observer.observe(i)
    return () => observer.disconnect()
  }, [width])

  return (
    <div ref={outer} className={cn("overflow-hidden rounded-lg ring-1 ring-border", className)} style={{ height: fit.height || undefined }}>
      <div
        ref={inner}
        inert
        className="pn-storefront origin-top-left bg-background text-foreground"
        style={{ width, transform: `scale(${fit.scale})` }}
      >
        {children}
      </div>
    </div>
  )
}
