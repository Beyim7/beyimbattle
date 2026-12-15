"use client";
import { RouteError } from "@/components/loading/route-error";
export default function AdminError({ reset }: { error: Error & { digest?: string }; reset: () => void }) { return <RouteError reset={reset} title="Admin data unavailable" />; }
