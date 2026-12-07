"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/** Re-renders the server part of a page every few seconds without a reload, so new cases appear on their own. */
export default function LiveRefresh({ everyMs }: { everyMs: number }) {
  const router = useRouter();
  useEffect(() => {
    const t = setInterval(() => {
      if (document.visibilityState === "visible") router.refresh();
    }, everyMs);
    return () => clearInterval(t);
  }, [router, everyMs]);
  return null;
}
