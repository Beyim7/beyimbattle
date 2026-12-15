"use client";
import { RouteError } from "@/components/loading/route-error";
export default function DashboardError({ reset }: { error: Error & { digest?: string }; reset: () => void }) { return <RouteError reset={reset} title="Player Hub unavailable" />; }
