import { cn } from "@/lib/utils";

export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden="true" className={cn("animate-pulse rounded bg-arena-elevated", className)} />;
}

function LoadingRegion({ children, label = "Loading content" }: { children: React.ReactNode; label?: string }) {
  return (
    <section role="status" aria-label={label} aria-busy="true" className="mx-auto w-full max-w-7xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
      <span className="sr-only">{label}</span>
      {children}
    </section>
  );
}

export function PublicPageSkeleton() {
  return (
    <LoadingRegion label="Loading page">
      <div className="arena-panel space-y-4 rounded p-6 sm:p-10">
        <Skeleton className="h-3 w-28 bg-brand/20" />
        <Skeleton className="h-10 w-3/4 max-w-xl" />
        <Skeleton className="h-4 w-full max-w-2xl" />
        <div className="flex gap-3 pt-2"><Skeleton className="h-11 w-36" /><Skeleton className="h-11 w-28" /></div>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-28 rounded border border-arena-border" />)}
      </div>
      <div className="grid gap-4 md:grid-cols-3">
        {Array.from({ length: 3 }, (_, i) => <Skeleton key={i} className="h-52 rounded border border-arena-border" />)}
      </div>
    </LoadingRegion>
  );
}

export function ListingSkeleton({ rows = 6 }: { rows?: number }) {
  return (
    <LoadingRegion label="Loading results">
      <div className="space-y-3"><Skeleton className="h-8 w-64" /><Skeleton className="h-4 w-96 max-w-full" /></div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: rows }, (_, i) => (
          <div key={i} className="arena-panel space-y-4 rounded p-4">
            <Skeleton className="h-36 w-full rounded" /><Skeleton className="h-5 w-3/4" />
            <Skeleton className="h-4 w-1/2" /><Skeleton className="h-10 w-full" />
          </div>
        ))}
      </div>
    </LoadingRegion>
  );
}

export function DashboardSkeleton() {
  return (
    <LoadingRegion label="Loading player hub">
      <div className="space-y-2"><Skeleton className="h-8 w-56" /><Skeleton className="h-4 w-72 max-w-full" /></div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">{Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-28 rounded border border-arena-border" />)}</div>
      <div className="grid gap-6 lg:grid-cols-2"><Skeleton className="h-64 rounded border border-arena-border" /><Skeleton className="h-64 rounded border border-arena-border" /></div>
    </LoadingRegion>
  );
}

export function WalletSkeleton() {
  return (
    <LoadingRegion label="Loading wallet">
      <div className="grid gap-4 sm:grid-cols-3">{Array.from({ length: 3 }, (_, i) => <Skeleton key={i} className="h-28 rounded border border-arena-border" />)}</div>
      <div className="grid gap-6 lg:grid-cols-2">{Array.from({ length: 2 }, (_, i) => <Skeleton key={i} className="h-80 rounded border border-arena-border" />)}</div>
      <Skeleton className="h-56 rounded border border-arena-border" />
    </LoadingRegion>
  );
}

export function DetailSkeleton() {
  return (
    <LoadingRegion label="Loading details">
      <Skeleton className="h-64 w-full rounded border border-arena-border" />
      <div className="grid gap-6 lg:grid-cols-[1fr_20rem]"><div className="space-y-4"><Skeleton className="h-8 w-2/3" /><Skeleton className="h-48 rounded border border-arena-border" /><Skeleton className="h-40 rounded border border-arena-border" /></div><Skeleton className="h-80 rounded border border-arena-border" /></div>
    </LoadingRegion>
  );
}

export function TableSkeleton({ rows = 8 }: { rows?: number }) {
  return (
    <LoadingRegion label="Loading management data">
      <div className="flex items-center justify-between gap-4"><Skeleton className="h-8 w-56" /><Skeleton className="h-10 w-32" /></div>
      <div className="overflow-hidden rounded border border-arena-border">
        <Skeleton className="h-11 rounded-none" />
        {Array.from({ length: rows }, (_, i) => <Skeleton key={i} className="h-14 rounded-none border-t border-arena-border" />)}
      </div>
    </LoadingRegion>
  );
}

export function ProfileSkeleton() {
  return (
    <LoadingRegion label="Loading player profile">
      <div className="arena-panel flex flex-col gap-5 rounded p-6 sm:flex-row sm:items-center"><Skeleton className="size-24 shrink-0 rounded-full" /><div className="flex-1 space-y-3"><Skeleton className="h-8 w-56" /><Skeleton className="h-4 w-72 max-w-full" /></div><Skeleton className="h-16 w-32" /></div>
      <div className="grid gap-4 sm:grid-cols-3">{Array.from({ length: 3 }, (_, i) => <Skeleton key={i} className="h-24 rounded border border-arena-border" />)}</div>
      <Skeleton className="h-64 rounded border border-arena-border" />
    </LoadingRegion>
  );
}
