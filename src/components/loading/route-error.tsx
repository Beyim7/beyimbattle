"use client";

import { useEffect } from "react";
import { Button } from "@/components/ui/button";

export function RouteError({ reset, title = "This page couldn't load" }: { reset: () => void; title?: string }) {
  useEffect(() => {
    window.dispatchEvent(new Event("beyim:navigation-error"));
  }, []);

  return (
    <section role="alert" className="mx-auto flex min-h-[40vh] max-w-3xl flex-col items-start justify-center gap-4 px-4 py-12">
      <p className="text-xs font-bold uppercase tracking-[0.2em] text-brand">B! · Recovery</p>
      <h1 className="font-display text-2xl font-black text-arena-text">{title}</h1>
      <p className="max-w-xl text-sm text-arena-muted">Something went wrong while loading this content. Your account and submitted actions have not been assumed successful. Try again when you’re ready.</p>
      <Button onClick={reset}>Try again</Button>
    </section>
  );
}
