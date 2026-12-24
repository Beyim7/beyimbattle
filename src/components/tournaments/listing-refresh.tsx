"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

// Refresh server-filtered listings once per boundary, including after a sleeping tab resumes.
export function ListingRefresh({ at, rendered }: { at: number | null; rendered: number }) {
  const router = useRouter();
  useEffect(() => {
    if (at === null) return;
    const deadline = at;
    const skew = Math.abs(Date.now() - rendered) > 60000 ? Date.now() - rendered : 0;
    let timer: ReturnType<typeof setTimeout>;
    let done = false;
    function check() {
      clearTimeout(timer);
      if (done || document.hidden) return;
      const left = deadline + skew - Date.now();
      if (left <= 0) {
        done = true;
        router.refresh();
      } else {
        timer = setTimeout(check, Math.min(left + 500, 2147483647));
      }
    }
    check();
    document.addEventListener("visibilitychange", check);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", check);
    };
  }, [at, rendered, router]);
  return null;
}
