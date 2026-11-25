"use client";

import { useEffect, useRef } from "react";

/**
 * Runs `onNudge` on each nudge of `kind`, after every reconnect, and (with
 * `initial`) once on subscribing. One EventSource per tab, shared.
 */
type Kind = "support" | "notification";
type Fn = () => void;

const listeners = new Map<Kind, Set<Fn>>();
let source: EventSource | null = null;

function open() {
  if (source) return;
  let connected = false;
  source = new EventSource("/api/realtime");
  const fire = (kind: Kind) => () => listeners.get(kind)?.forEach((fn) => fn());
  source.addEventListener("support", fire("support"));
  source.addEventListener("notification", fire("notification"));
  source.addEventListener("open", () => {
    if (connected) listeners.forEach((set) => set.forEach((fn) => fn()));
    connected = true;
  });
}

export function useNudge(kind: Kind, onNudge: Fn, enabled = true, { initial = true } = {}) {
  const latest = useRef(onNudge);
  useEffect(() => {
    latest.current = onNudge;
  });
  useEffect(() => {
    if (!enabled) return;
    const fn = () => latest.current();
    const set = listeners.get(kind) ?? new Set<Fn>();
    set.add(fn);
    listeners.set(kind, set);
    open();
    if (initial) fn();
    return () => {
      set.delete(fn);
      if ([...listeners.values()].every((s) => s.size === 0)) {
        source?.close();
        source = null;
      }
    };
  }, [kind, enabled, initial]);
}
