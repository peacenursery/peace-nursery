import * as React from "react"

const MOBILE_BREAKPOINT = 768
const MOBILE_QUERY = `(max-width: ${MOBILE_BREAKPOINT - 1}px)`

/**
 * Subscribing to matchMedia is exactly what useSyncExternalStore is for.
 *
 * The previous version used useState plus an effect that called setState
 * synchronously in the effect body, which triggers a second render on every
 * mount — the cascading-render pattern React explicitly warns about. It also
 * meant the first paint always reported "not mobile" regardless of the real
 * viewport, so anything branching on this briefly rendered the desktop
 * layout before correcting itself.
 *
 * The server snapshot stays false because there is no viewport to measure
 * during SSR; the client corrects it on hydration without an extra render.
 */
function subscribe(onStoreChange: () => void) {
  const mql = window.matchMedia(MOBILE_QUERY)
  mql.addEventListener("change", onStoreChange)
  return () => mql.removeEventListener("change", onStoreChange)
}

function getSnapshot() {
  return window.matchMedia(MOBILE_QUERY).matches
}

function getServerSnapshot() {
  return false
}

export function useIsMobile() {
  return React.useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot)
}
