"use client";

import { useEffect, useRef } from "react";

/**
 * Calls `onNudge` whenever the server nudges this user with `kind`
 * (lib/realtime.ts), and after every reconnect, which covers anything that
 * changed while the stream was down. With `initial` (default) it also runs
 * once on subscribing, so a widget can use it as its first load.
 * One EventSource per tab, shared by every widget that listens.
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
