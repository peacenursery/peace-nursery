"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";

/**
 * Asks before a link, a reload or closing the tab throws away unsaved work.
 * shortcut: the browser's Back button isn't caught (Next has no hook for it), add it when Next does.
 */
export function UnsavedGuard({ dirty }: { dirty: boolean }) {
  const [leavingTo, setLeavingTo] = useState<string | null>(null);
  const router = useRouter();

  useEffect(() => {
    if (!dirty) return;
    const onUnload = (e: BeforeUnloadEvent) => e.preventDefault();
    // On the window and capturing, so it runs before Next's own link handler.
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const link = (e.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!link || link.target === "_blank" || link.hasAttribute("download") || link.origin !== location.origin) return;
      if (link.pathname === location.pathname && link.search === location.search) return;
      e.preventDefault();
      e.stopPropagation();
      setLeavingTo(link.pathname + link.search + link.hash);
    };
    window.addEventListener("beforeunload", onUnload);
    window.addEventListener("click", onClick, true);
    return () => {
      window.removeEventListener("beforeunload", onUnload);
      window.removeEventListener("click", onClick, true);
    };
  }, [dirty]);

  return (
    <ConfirmDialog
      open={leavingTo !== null}
      onOpenChange={(open) => !open && setLeavingTo(null)}
      title="Leave without saving?"
      confirm="Leave"
      cancel="Keep editing"
      destructive
      onConfirm={async () => router.push(leavingTo!)}
    >
      What you changed on this page will be lost.
    </ConfirmDialog>
  );
}
