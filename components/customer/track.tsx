"use client"

import { useEffect } from "react"

type FunnelEvent = "VIEW_ITEM" | "ADD_TO_CART" | "BEGIN_CHECKOUT"

/** Fire-and-forget funnel event (app/api/events). Never throws, never waits. */
export function track(name: FunnelEvent, productId?: string) {
  try {
    navigator.sendBeacon("/api/events", new Blob([JSON.stringify({ name, productId })], { type: "application/json" }))
  } catch {}
}

/** Records one event when the page it sits on mounts. */
export function TrackOnMount({ name, productId }: { name: FunnelEvent; productId?: string }) {
  useEffect(() => track(name, productId), [name, productId])
  return null
}
