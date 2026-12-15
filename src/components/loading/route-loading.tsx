"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";

const FALLBACK_RECOVERY_MS = 15_000;

export function RouteLoading({ children, label = "Loading page" }: { children: React.ReactNode; label?: string }) {
  const [takingLong, setTakingLong] = useState(false);
  const router = useRouter();

  useEffect(() => {
    const timeout = setTimeout(() => setTakingLong(true), FALLBACK_RECOVERY_MS);
    return () => clearTimeout(timeout);
  }, []);

  if (takingLong) {
    return (
      <section role="status" aria-live="polite" className="mx-auto my-8 max-w-3xl rounded border border-arena-border bg-arena-surface p-5">
        <p className="text-xs font-bold uppercase tracking-[0.2em] text-brand">B! · {label}</p>
        <p className="mt-2 text-sm text-arena-muted">This is taking longer than expected. The page has not reported success; you can safely retry loading it.</p>
        <Button className="mt-4" onClick={() => router.refresh()}>Try again</Button>
      </section>
    );
  }

  return <>{children}</>;
}
